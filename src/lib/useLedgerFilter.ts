'use client';

import { useState, useMemo, useCallback } from 'react';

export function useLedgerFilter<T>(
  items: readonly T[],
  getYear: (item: T) => string,
  recentLimit = 12
) {
  const [yearFilter, setYearFilter] = useState<string>('ALL');
  const [showRecentOnly, setShowRecentOnly] = useState<boolean>(true);

  const availableYears = useMemo(() => {
    const yearSet = new Set<string>();
    for (const item of items) {
      const yr = getYear(item);
      if (yr) yearSet.add(yr);
    }
    return Array.from(yearSet).sort((a, b) => b.localeCompare(a));
  }, [items, getYear]);

  const effectiveYear =
    yearFilter !== 'ALL' && availableYears.includes(yearFilter)
      ? yearFilter
      : 'ALL';

  const yearFilteredItems = useMemo(() => {
    if (effectiveYear === 'ALL') return items;
    return items.filter((item) => getYear(item) === effectiveYear);
  }, [items, effectiveYear, getYear]);

  const displayedItems = useMemo(() => {
    if (!showRecentOnly) return yearFilteredItems;
    return yearFilteredItems.slice(0, recentLimit);
  }, [yearFilteredItems, showRecentOnly, recentLimit]);

  const handleYearChange = useCallback((nextYear: string) => {
    setYearFilter(nextYear);
    if (nextYear !== 'ALL') {
      setShowRecentOnly(false);
    }
  }, []);

  return {
    availableYears,
    effectiveYear,
    yearFilteredItems,
    displayedItems,
    showRecentOnly,
    setShowRecentOnly,
    handleYearChange,
  };
}