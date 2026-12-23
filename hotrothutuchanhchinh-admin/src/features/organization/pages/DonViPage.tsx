import { useCallback, useEffect, useState } from 'react';
import { Tabs, Tag } from 'antd';
import {
  ApartmentOutlined,
  BankOutlined,
  ClusterOutlined,
} from '@ant-design/icons';
import { useSearchParams } from 'react-router-dom';
import { PageHeader } from '@/shared/components/ui/PageHeader';
import { organizationApi } from '../services/organizationApi';
import { PhongBanPanel } from './PhongBanPage';
import { KhoaBoMonPanel } from './KhoaBoMonPage';

type DonViTabKey = 'phong' | 'trung-tam' | 'khoa';

const VALID_TABS = new Set<DonViTabKey>(['phong', 'trung-tam', 'khoa']);

const resolveTab = (raw: string | null): DonViTabKey => {
  if (raw && VALID_TABS.has(raw as DonViTabKey)) return raw as DonViTabKey;
  if (raw === 'bo-mon') return 'khoa';
  return 'phong';
};

export function DonViPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = resolveTab(searchParams.get('tab'));

  const [counts, setCounts] = useState<{ phong?: number; trungTam?: number; khoa?: number }>({});

  // Tải nhanh số lượng đơn vị đang hoạt động để hiển thị badge trên các tab
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      organizationApi.phongBans.all({ isActive: 'all' }).catch(() => null),
      organizationApi.khoas.list({ limit: 200, isActive: 'all' }).catch(() => null),
    ]).then(([pbRes, khoaRes]) => {
      if (cancelled) return;
      const next: { phong?: number; trungTam?: number; khoa?: number } = {};
      const pbs = pbRes?.data?.data;
      if (Array.isArray(pbs)) {
        next.phong = pbs.filter((u) => u.kind === 'phong' && u.isActive !== false).length;
        next.trungTam = pbs.filter((u) => u.kind === 'trung_tam' && u.isActive !== false).length;
      }
      const khoas = khoaRes?.data?.data;
      if (Array.isArray(khoas)) {
        next.khoa = khoas.filter((k) => k.isActive !== false).length;
      }
      setCounts((prev) => ({ ...prev, ...next }));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleTabChange = useCallback(
    (key: string) => {
      const next = new URLSearchParams(searchParams);
      next.set('tab', key);
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  const handlePhongCounts = useCallback((nextCounts: { phong: number; trungTam: number }) => {
    setCounts((prev) => ({ ...prev, phong: nextCounts.phong, trungTam: nextCounts.trungTam }));
  }, []);

  const handleKhoaCount = useCallback((activeKhoaCount: number) => {
    setCounts((prev) => ({ ...prev, khoa: activeKhoaCount }));
  }, []);

  const renderBadge = (val?: number) =>
    typeof val === 'number' ? (
      <Tag className="!ml-1.5 !mr-0 !rounded-full !text-[11px] !leading-4 !px-1.5">{val}</Tag>
    ) : null;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Quản lý Đơn vị"
        subtitle="Cơ cấu tổ chức Trường Đại học Kỹ thuật - Công nghệ Cần Thơ: Phòng chức năng, Trung tâm và Khoa chuyên môn"
      />

      <Tabs
        activeKey={activeTab}
        onChange={handleTabChange}
        items={[
          {
            key: 'phong',
            label: (
              <span className="inline-flex items-center gap-1.5">
                <BankOutlined />
                <span>Phòng chức năng</span>
                {renderBadge(counts.phong)}
              </span>
            ),
          },
          {
            key: 'trung-tam',
            label: (
              <span className="inline-flex items-center gap-1.5">
                <ClusterOutlined />
                <span>Trung tâm</span>
                {renderBadge(counts.trungTam)}
              </span>
            ),
          },
          {
            key: 'khoa',
            label: (
              <span className="inline-flex items-center gap-1.5">
                <ApartmentOutlined />
                <span>Khoa chuyên môn</span>
                {renderBadge(counts.khoa)}
              </span>
            ),
          },
        ]}
      />

      {activeTab === 'phong' && (
        <PhongBanPanel key="phong" fixedKind="phong" onCountChange={handlePhongCounts} />
      )}

      {activeTab === 'trung-tam' && (
        <PhongBanPanel key="trung-tam" fixedKind="trung_tam" onCountChange={handlePhongCounts} />
      )}

      {activeTab === 'khoa' && (
        <KhoaBoMonPanel embeddedTab="khoa" onKhoaCountChange={handleKhoaCount} />
      )}
    </div>
  );
}
