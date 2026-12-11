import { sql } from '@/lib/db';
import { PolicyRuleRow } from '@/types/pension';

interface CleanNewsArticle {
  topic: string;
  title: string;
  source: string;
  url: string;
  pubDate: string;
}

interface DetectedItem {
  rule_key: string;
  effective_year: number;
  category: string;
  label: string;
  change_type: 'PARAM_AUTO' | 'LOGIC_NOTICE';
  proposed_value_num: number;
  unit: string;
  summary: string;
  law_basis: string;
  source_url: string;
  confidence_status: '시행확정' | '참고_추진중';
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]*>?/gm, '')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();
}

function extractTag(block: string, tagName: string): string {
  const regex = new RegExp(`<${tagName}[^>]*>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const match = block.match(regex);
  return match ? decodeXmlEntities(match[1]) : '';
}

// 1단계: 공개 Google 뉴스 한국어 RSS 5개 주제를 병렬(Promise.all)로 동시 수집
async function fetchPolicyNewsFromRss(): Promise<{
  success: boolean;
  articles: CleanNewsArticle[];
  errorMessage?: string;
}> {
  const searchQueries = [
    {
      topic: '국민연금',
      query: '국민연금 보험료율 A값 기준소득월액 확정 개정 when:180d',
    },
    {
      topic: '퇴직연금',
      query:
        '퇴직연금 퇴직소득세 감면율 DC 위험자산 한도 근속연수공제 개정 확정 when:180d',
    },
    {
      topic: '연금세제',
      query:
        '연금저축 IRP 세액공제 연금소득세 분리과세 한도 세법개정 확정 when:180d',
    },
    {
      topic: 'ISA',
      query: '중개형 ISA 비과세 한도 납입한도 개정 확정 when:180d',
    },
    {
      topic: '교직원공제회',
      query:
        '교직원공제회 장기저축급여 급여율 퇴직급여율 분할급여금 금리 인상 인하 조정 when:180d',
    },
  ];

  const results = await Promise.all(
    searchQueries.map(async ({ topic, query }) => {
      const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(
        query
      )}&hl=ko&gl=KR&ceid=KR:ko`;

      try {
        const res = await fetch(rssUrl, {
          method: 'GET',
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; RetirePlanBot/1.0)',
          },
          cache: 'no-store',
          signal: AbortSignal.timeout(4500),
        });

        if (!res.ok) return [] as CleanNewsArticle[];

        const xmlText = await res.text();
        const itemMatches = xmlText.match(/<item>[\s\S]*?<\/item>/gi) || [];

        return itemMatches.slice(0, 5).map((itemXml) => ({
          topic,
          title: extractTag(itemXml, 'title'),
          source: extractTag(itemXml, 'source') || '언론 보도',
          url: extractTag(itemXml, 'link'),
          pubDate: extractTag(itemXml, 'pubDate'),
        }));
      } catch {
        return [] as CleanNewsArticle[];
      }
    })
  );

  const articles: CleanNewsArticle[] = [];
  const seenTitles = new Set<string>();

  for (const list of results) {
    for (const item of list) {
      if (!item.title || seenTitles.has(item.title)) continue;
      seenTitles.add(item.title);
      articles.push(item);
    }
  }

  if (articles.length === 0) {
    return {
      success: false,
      articles: [],
      errorMessage:
        '공개 뉴스 RSS 피드에서 기사를 가져오지 못했습니다. 잠시 후 다시 시도해 주세요.',
    };
  }

  return { success: true, articles };
}

export async function runPolicyDetection() {
  const startedAt = Date.now();
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return {
      success: false,
      insertedCount: 0,
      message: '.env.local에 GEMINI_API_KEY가 설정되어 있지 않습니다.',
    };
  }

  // RSS 수집과 현재 DB 정책 조회를 동시에 실행
  const [rssResult, currentRulesRaw] = await Promise.all([
    fetchPolicyNewsFromRss(),
    sql`SELECT * FROM policy_rules ORDER BY category ASC, rule_key ASC, effective_year DESC`,
  ]);

  if (!rssResult.success) {
    return {
      success: false,
      insertedCount: 0,
      message: rssResult.errorMessage || '뉴스 수집 중 오류가 발생했습니다.',
    };
  }

  const currentRules = currentRulesRaw as unknown as PolicyRuleRow[];
  const todayStr = new Date().toISOString().slice(0, 10);

  const compactRules = JSON.stringify(
    currentRules.map((r) => ({
      k: r.rule_key,
      y: r.effective_year,
      c: r.category,
      l: r.label,
      v: r.value_num,
      u: r.unit,
    }))
  );

  const compactNews = JSON.stringify(
    rssResult.articles.map((a) => ({
      t: a.topic,
      h: a.title,
      u: a.url,
      d: a.pubDate,
    }))
  );

  const prompt = `오늘:${todayStr}. 대한민국 연금·퇴직소득세·교직원공제회 급여율 모니터링 AI.
현재DB(k=rule_key,y=effective_year,c=category,l=label,v=value_num,u=unit):${compactRules}
최신뉴스(t=주제,h=제목,u=url,d=날짜):${compactNews}
규칙:
1. 최신뉴스와 확정 법령·공지 기준으로 현재DB의 rule_key 중 수치가 바뀌었거나 신규 연도 확정값이 나온 항목만 추출(change_type="PARAM_AUTO").
2. 근속연수공제 구간·과세표준 구간 등 계산식 구조 자체가 개정 확정된 경우 change_type="LOGIC_NOTICE"로 보고.
3. 추측성 기사 제외. 공포·고시·국회통과·공제회 공식조정 확정은 confidence_status="시행확정", 정부안은 "참고_추진중".
4. source_url은 최신뉴스의 u 중 가장 관련 높은 링크 그대로 사용.
5. 현재DB와 (rule_key,effective_year,value_num)이 동일하면 제외. 변경 없으면 [] 반환.
6. 교직원공제회(rule_key="KTC_SAVINGS_RATE", category="교직원공제회")는 반드시 '장기저축급여(퇴직급여율)' 또는 '장기저축급여 분할급여금'의 연복리 급여율(%) 신규 조정만 추출할 것. 목돈급여·퇴직생활급여(부가금형)·대여이율(일반대여/복지누리대여)은 절대 제외하며, 기사에 언급된 조정 전 구금리(예: 기존 4.70% 등)를 신규 변경으로 오인하지 말 것.
출력형식(JSON 배열만):
[{"rule_key":"","effective_year":2027,"category":"퇴직연금","label":"","change_type":"PARAM_AUTO","proposed_value_num":0,"unit":"%","summary":"1문장 요약","law_basis":"근거법령 또는 공제회 공지","source_url":"","confidence_status":"시행확정"}]`;

  const candidateModels = [
    process.env.GEMINI_MODEL?.trim() || 'gemini-flash-lite-latest',
    'gemini-flash-latest',
  ].filter((v, idx, arr) => Boolean(v) && arr.indexOf(v) === idx);

  let response: Response | null = null;
  let lastErrorSummary = '';

  for (const modelName of candidateModels) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          signal: AbortSignal.timeout(12000),
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0.1,
              maxOutputTokens: 1024,
              responseMimeType: 'application/json',
            },
          }),
        }
      );

      if (res.ok) {
        response = res;
        break;
      }

      const rawErr = await res.text();
      let detailReason = rawErr.slice(0, 160);
      try {
        const parsed = JSON.parse(rawErr);
        if (parsed?.error?.message) {
          detailReason = parsed.error.message;
        }
      } catch {
        // 원문 유지
      }

      lastErrorSummary = `(${modelName}, HTTP ${res.status}) ${detailReason}`;

      if (![404, 429, 500, 503].includes(res.status)) {
        return {
          success: false,
          insertedCount: 0,
          message: `Gemini 분석 API 호출 실패 ${lastErrorSummary}`,
        };
      }
    } catch {
      lastErrorSummary = `(${modelName}) 응답 시간 초과`;
    }
  }

  if (!response) {
    return {
      success: false,
      insertedCount: 0,
      message: `Gemini 분석 API 일시 오류 ${lastErrorSummary}`,
    };
  }

  const data = await response.json();
  const rawText: string =
    data?.candidates?.[0]?.content?.parts
      ?.map((p: { text?: string }) => p.text || '')
      .join('\n') || '[]';

  const jsonMatch = rawText.match(/\[[\s\S]*\]/);
  const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);

  if (!jsonMatch) {
    return {
      success: true,
      insertedCount: 0,
      message: `최신 정책 뉴스 ${rssResult.articles.length}건을 점검 완료했습니다(${elapsedSec}초). 현재 DB가 모두 최신 상태입니다.`,
    };
  }

  let detectedList: DetectedItem[] = [];
  try {
    detectedList = JSON.parse(jsonMatch[0]);
  } catch {
    return {
      success: false,
      insertedCount: 0,
      message: 'AI 분석 결과(JSON) 해석 중 오류가 발생했습니다. 다시 시도해 주세요.',
    };
  }

  let insertedCount = 0;

  for (const item of detectedList) {
    if (
      !item.rule_key ||
      !item.effective_year ||
      item.proposed_value_num === undefined
    ) {
      continue;
    }

    const targetYear = Number(item.effective_year);
    const proposedVal = Number(item.proposed_value_num);

    const exactMatch = currentRules.find(
      (r) =>
        r.rule_key === item.rule_key && Number(r.effective_year) === targetYear
    );
    const latestPrev = currentRules
      .filter(
        (r) =>
          r.rule_key === item.rule_key && Number(r.effective_year) <= targetYear
      )
      .sort((a, b) => Number(b.effective_year) - Number(a.effective_year))[0];

    const existedBefore = Boolean(exactMatch);
    const currentVal = exactMatch
      ? Number(exactMatch.value_num)
      : latestPrev
      ? Number(latestPrev.value_num)
      : null;

    if (exactMatch && Number(exactMatch.value_num) === proposedVal) {
      continue;
    }

    const existingProposal = await sql`
      SELECT id FROM policy_proposals
      WHERE rule_key = ${item.rule_key}
        AND effective_year = ${targetYear}
        AND proposed_value_num = ${proposedVal}
        AND status IN ('PENDING', 'REJECTED')
      LIMIT 1
    `;
    if (existingProposal.length > 0) continue;

    await sql`
      INSERT INTO policy_proposals (
        rule_key, effective_year, category, label, change_type,
        current_value_num, proposed_value_num, unit,
        summary, law_basis, source_url, confidence_status, status, existed_before
      )
      VALUES (
        ${item.rule_key},
        ${targetYear},
        ${item.category || '국민연금'},
        ${item.label || item.rule_key},
        ${item.change_type === 'LOGIC_NOTICE' ? 'LOGIC_NOTICE' : 'PARAM_AUTO'},
        ${currentVal},
        ${proposedVal},
        ${item.unit || '원'},
        ${item.summary || '정책 변경 감지'},
        ${item.law_basis || '관련 법령 개정'},
        ${item.source_url || ''},
        ${item.confidence_status === '참고_추진중' ? '참고_추진중' : '시행확정'},
        'PENDING',
        ${existedBefore}
      )
    `;
    insertedCount += 1;
  }

  return {
    success: true,
    insertedCount,
    message:
      insertedCount > 0
        ? `최신 정책 뉴스 ${rssResult.articles.length}건을 분석해(${elapsedSec}초) 신규 정책 변경안 ${insertedCount}건을 승인 대기함에 등록했습니다.`
        : `최신 정책 뉴스 ${rssResult.articles.length}건을 점검 완료했습니다(${elapsedSec}초). 현재 DB가 모두 최신 상태입니다.`,
  };
}