import { neon } from '@neondatabase/serverless';

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL 환경변수가 .env.local에 설정되지 않았습니다.');
}

// Neon DB (retire-plan) 서버리스 SQL 클라이언트
export const sql = neon(process.env.DATABASE_URL);