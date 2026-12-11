'use client';

import React, { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import {
  Layers,
  Landmark,
  Briefcase,
  Coins,
  ShieldAlert,
  Map,
  HeartHandshake,
  BellRing,
  Lock,
} from 'lucide-react';
import {
  AccountRow,
  TransactionRow,
  MilestoneRow,
  PolicyRuleRow,
  PolicyProposalRow,
  TabKey,
  PortfolioHoldingRow,
  IsaCycleRow,
  SpouseUnitChangeRow,
  AssetSnapshotRow,
} from '@/types/pension';
import { lockScreenAction } from '@/app/actions/auth';
import UiFeedbackProvider from '@/components/common/UiFeedbackProvider';
import TotalPensionTab from '@/components/tabs/TotalPensionTab';

function TabLoadingSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
        <div className="h-4 w-48 bg-slate-200 rounded" />
        <div className="h-7 w-80 bg-slate-200 rounded" />
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 pt-2">
          <div className="h-24 bg-slate-100 rounded-xl" />
          <div className="h-24 bg-slate-100 rounded-xl" />
          <div className="h-24 bg-slate-100 rounded-xl" />
          <div className="h-24 bg-slate-100 rounded-xl" />
        </div>
      </div>
      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
        <div className="h-5 w-64 bg-slate-200 rounded" />
        <div className="h-40 bg-slate-100 rounded-xl" />
      </div>
    </div>
  );
}

const NationalPensionTab = dynamic(
  () => import('@/components/tabs/NationalPensionTab'),
  { loading: () => <TabLoadingSkeleton /> }
);
const RetirementPensionTab = dynamic(
  () => import('@/components/tabs/RetirementPensionTab'),
  { loading: () => <TabLoadingSkeleton /> }
);
const PersonalPensionTab = dynamic(
  () => import('@/components/tabs/PersonalPensionTab'),
  { loading: () => <TabLoadingSkeleton /> }
);
const EmergencyFundTab = dynamic(
  () => import('@/components/tabs/EmergencyFundTab'),
  { loading: () => <TabLoadingSkeleton /> }
);
const RoadmapTab = dynamic(() => import('@/components/tabs/RoadmapTab'), {
  loading: () => <TabLoadingSkeleton />,
});
const SpousePensionTab = dynamic(
  () => import('@/components/tabs/SpousePensionTab'),
  { loading: () => <TabLoadingSkeleton /> }
);
const PolicyUpdateDrawer = dynamic(
  () => import('@/components/PolicyUpdateDrawer')
);

interface DashboardShellProps {
  accounts: AccountRow[];
  npsTransactions: TransactionRow[];
  dcTransactions: TransactionRow[];
  dcHoldings: PortfolioHoldingRow[];
  personalTransactions: TransactionRow[];
  personalHoldings: PortfolioHoldingRow[];
  emergencyTransactions: TransactionRow[];
  emergencyHoldings: PortfolioHoldingRow[];
  isaCycles: IsaCycleRow[];
  milestones: MilestoneRow[];
  policyRules: PolicyRuleRow[];
  policyProposals: PolicyProposalRow[];
  spouseUnitChanges: SpouseUnitChangeRow[];
  assetSnapshots: AssetSnapshotRow[];
}

export default function DashboardShell({
  accounts,
  npsTransactions,
  dcTransactions,
  dcHoldings,
  personalTransactions,
  personalHoldings,
  emergencyTransactions,
  emergencyHoldings,
  isaCycles,
  milestones,
  policyRules,
  policyProposals,
  spouseUnitChanges,
  assetSnapshots,
}: DashboardShellProps) {
  const router = useRouter();
  const [isLockPending, startLockTransition] = useTransition();
  const [activeTab, setActiveTab] = useState<TabKey>('total');
  const [isPolicyModalOpen, setIsPolicyModalOpen] = useState(false);
  const [isLocking, setIsLocking] = useState(false);

  const isLockBusy = isLocking || isLockPending;

  const dcAccount = accounts.find((a) => a.account_code === 'DC_SHINHAN');
  const pendingCount = policyProposals.filter(
    (p) => p.status === 'PENDING'
  ).length;

  const handleLockScreen = async () => {
    if (isLockBusy) return;
    setIsLocking(true);
    try {
      await lockScreenAction();
      startLockTransition(() => {
        router.refresh();
      });
    } catch {
      setIsLocking(false);
    }
  };

  const handleTabChange = (nextTab: TabKey) => {
    setActiveTab(nextTab);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const tabs: {
    key: TabKey;
    label: string;
    subLabel: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { key: 'total', label: '1. 총연금', subLabel: '통합·시기비교', icon: Layers },
    {
      key: 'national',
      label: '2. 국민연금',
      subLabel: '현재·명목가치',
      icon: Landmark,
    },
    {
      key: 'retirement',
      label: '3. 퇴직연금',
      subLabel: 'DC·월배당/분할',
      icon: Briefcase,
    },
    {
      key: 'personal',
      label: '4. 개인연금',
      subLabel: '배당전환수급',
      icon: Coins,
    },
    {
      key: 'emergency',
      label: '5. 비상금',
      subLabel: 'ISA·연금2학자금',
      icon: ShieldAlert,
    },
    {
      key: 'roadmap',
      label: '6. 로드맵',
      subLabel: `${milestones.length}대실행일정`,
      icon: Map,
    },
    {
      key: 'spouse',
      label: '7. 배우자',
      subLabel: '사학·공제회',
      icon: HeartHandshake,
    },
  ];

  return (
    <UiFeedbackProvider>
      <div className="min-h-screen bg-[#f4f6f9] text-slate-900 pb-28">
        <header className="border-b border-slate-200 bg-white/95 backdrop-blur sticky top-0 z-20 px-4 py-3.5 md:px-8 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
          <div className="max-w-6xl mx-auto flex flex-col md:flex-row md:items-center md:justify-between gap-2.5">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                  retire-plan
                </span>
                <span className="text-xs font-medium text-slate-500">
                  1979.08.18생 · 정년 2044.08 · 연금개시 2044.09 (만 65세)
                </span>
              </div>
              <h1 className="text-lg md:text-xl font-bold text-slate-900 mt-1">
                만 65세 월 300만 원 연금 & 학자금 통합 관리 시스템
              </h1>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsPolicyModalOpen(true)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition cursor-pointer ${
                  pendingCount > 0
                    ? 'bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-300 shadow-xs'
                    : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                }`}
              >
                <BellRing
                  className={`w-4 h-4 ${
                    pendingCount > 0
                      ? 'text-amber-600 animate-bounce'
                      : 'text-blue-600'
                  }`}
                />
                <span>
                  {pendingCount > 0
                    ? `정책 변경 감지 (${pendingCount}건 승인 대기)`
                    : '정부 정책 관리·점검'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleLockScreen}
                disabled={isLockBusy}
                className="px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border border-slate-200 bg-white hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 text-slate-600 transition cursor-pointer disabled:opacity-50"
                title="화면 즉시 잠금 (PIN 인증 필요)"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>{isLockBusy ? '잠금 중...' : '잠금'}</span>
              </button>
            </div>
          </div>
        </header>

        <main className="max-w-6xl mx-auto p-4 md:p-8">
          {activeTab === 'total' && (
            <TotalPensionTab
              accounts={accounts}
              npsTransactions={npsTransactions}
              dcTransactions={dcTransactions}
              dcHoldings={dcHoldings}
              personalTransactions={personalTransactions}
              personalHoldings={personalHoldings}
              emergencyTransactions={emergencyTransactions}
              emergencyHoldings={emergencyHoldings}
              isaCycles={isaCycles}
              milestones={milestones}
              policyRules={policyRules}
              spouseUnitChanges={spouseUnitChanges}
              assetSnapshots={assetSnapshots}
              onNavigateTab={handleTabChange}
            />
          )}
          {activeTab === 'national' && (
            <NationalPensionTab
              npsTransactions={npsTransactions}
              policyRules={policyRules}
            />
          )}
          {activeTab === 'retirement' && (
            <RetirementPensionTab
              account={dcAccount}
              dcTransactions={dcTransactions}
              dcHoldings={dcHoldings}
              policyRules={policyRules}
            />
          )}
          {activeTab === 'personal' && (
            <PersonalPensionTab
              personalTransactions={personalTransactions}
              personalHoldings={personalHoldings}
              policyRules={policyRules}
            />
          )}
          {activeTab === 'emergency' && (
            <EmergencyFundTab
              emergencyTransactions={emergencyTransactions}
              emergencyHoldings={emergencyHoldings}
              isaCycles={isaCycles}
              policyRules={policyRules}
            />
          )}
          {activeTab === 'roadmap' && <RoadmapTab milestones={milestones} />}
          {activeTab === 'spouse' && (
            <SpousePensionTab
              spouseUnitChanges={spouseUnitChanges}
              policyRules={policyRules}
            />
          )}
        </main>

        <nav className="fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur border-t border-slate-200 px-1.5 md:px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-[0_-4px_16px_rgba(15,23,42,0.06)]">
          <div className="max-w-6xl mx-auto grid grid-cols-7 gap-0.5 md:gap-2">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => handleTabChange(tab.key)}
                  className={`flex flex-col items-center justify-center py-2 px-0.5 md:px-1 rounded-xl transition cursor-pointer ${
                    isActive
                      ? 'bg-blue-50 text-blue-700 border border-blue-200 shadow-xs'
                      : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800 border border-transparent'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 md:w-5 md:h-5 mb-1 ${
                      isActive ? 'text-blue-600' : 'text-slate-400'
                    }`}
                  />
                  <span className="text-[10px] md:text-xs font-bold leading-tight whitespace-nowrap">
                    {tab.label}
                  </span>
                  <span
                    className={`hidden md:block text-[10px] mt-0.5 ${
                      isActive
                        ? 'text-blue-600/80 font-medium'
                        : 'text-slate-400'
                    }`}
                  >
                    {tab.subLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>

        {isPolicyModalOpen && (
          <PolicyUpdateDrawer
            isOpen={isPolicyModalOpen}
            onClose={() => setIsPolicyModalOpen(false)}
            policyRules={policyRules}
            policyProposals={policyProposals}
          />
        )}
      </div>
    </UiFeedbackProvider>
  );
}