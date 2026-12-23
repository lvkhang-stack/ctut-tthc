import { Card, Skeleton } from 'antd';
import {
  FileTextOutlined,
  ClockCircleOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  WarningOutlined,
  UserOutlined,
  RightOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import type { DashboardStats } from '../types/dashboard.types';

interface StatCardProps {
  title: string;
  value: number;
  icon: React.ReactNode;
  colorClass: string;
  label: string;
  to?: string;
}

export function StatCard({ title, value, icon, colorClass, label, to }: StatCardProps) {
  const navigate = useNavigate();
  const clickable = Boolean(to);

  const handleOpen = () => {
    if (to) navigate(to);
  };

  return (
    <Card
      role={clickable ? 'button' : undefined}
      tabIndex={clickable ? 0 : undefined}
      onClick={clickable ? handleOpen : undefined}
      onKeyDown={
        clickable
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleOpen();
              }
            }
          : undefined
      }
      className={`group border border-[var(--app-border)] shadow-none transition-all duration-200 rounded-xl bg-[var(--app-surface)] ${
        clickable
          ? 'cursor-pointer hover:border-[var(--app-accent)]/50 hover:shadow-sm focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/30'
          : ''
      }`}
    >
      <div className="flex justify-between items-start">
        <div className="space-y-1">
          <span className="text-[11px] font-semibold text-[var(--app-text-muted)] uppercase tracking-wide block">
            {title}
          </span>
          <h3 className="text-2xl sm:text-3xl font-semibold text-[var(--app-text)] tracking-tight m-0">
            {value.toLocaleString('vi-VN')}
          </h3>
        </div>

        <div className={`w-11 h-11 rounded-lg flex items-center justify-center text-base ${colorClass}`}>
          {icon}
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2">
        <span className="text-[11px] text-[var(--app-text-muted)] font-medium">{label}</span>
        {clickable && (
          <RightOutlined className="text-[10px] text-[var(--app-text-muted)] opacity-60 group-hover:opacity-100 group-hover:text-[var(--app-accent)] group-hover:translate-x-0.5 transition-all shrink-0" />
        )}
      </div>
    </Card>
  );
}

interface DashboardStatsGridProps {
  stats: DashboardStats | null;
  loading?: boolean;
  assistantMode?: boolean;
  staffMode?: boolean;
  showAssistantPending?: boolean;
}

export function DashboardStatsGrid({
  stats,
  loading,
  assistantMode,
  staffMode,
  showAssistantPending,
}: DashboardStatsGridProps) {
  const isAssistant = assistantMode ?? stats?.mode === 'assistant';
  const isStaff = staffMode ?? stats?.mode === 'staff';

  if (loading && !stats) {
    const skeletonCount = isStaff ? 4 : 5;
    return (
      <div
        className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 ${
          skeletonCount === 4 ? 'xl:grid-cols-4' : 'xl:grid-cols-5'
        } gap-5 mb-6`}
      >
        {Array.from({ length: skeletonCount }).map((_, index) => (
          <Card key={index} className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)]">
            <Skeleton active paragraph={{ rows: 2 }} />
          </Card>
        ))}
      </div>
    );
  }

  const cards = isAssistant
    ? [
        ...(showAssistantPending
          ? [
              {
                title: 'Chờ kiểm tra',
                value: stats?.myPendingCount ?? 0,
                icon: <FileTextOutlined className="text-blue-600 dark:text-blue-400" />,
                colorClass: 'bg-blue-50 dark:bg-blue-950/40',
                label: 'khớp danh sách Hồ sơ chờ kiểm tra',
                to: '/workflows/pending',
              },
            ]
          : []),
        {
          title: 'Chờ lãnh đạo ký',
          value: stats?.waitingLeader ?? stats?.pendingApprovals ?? 0,
          icon: <ClockCircleOutlined className="text-amber-600 dark:text-amber-400" />,
          colorClass: 'bg-amber-50 dark:bg-amber-950/40',
          label: 'đơn thuộc đơn vị đang chờ lãnh đạo ký',
          to: '/workflows/assistant-monitor?filter=waiting_leader',
        },
        {
          title: 'Quá hạn',
          value: stats?.overdueCount ?? 0,
          icon: <WarningOutlined className="text-rose-500 dark:text-rose-400" />,
          colorClass: 'bg-rose-50 dark:bg-rose-950/40',
          label: 'cần nhắc lãnh đạo xử lý ngay',
          to: '/workflows/assistant-monitor?filter=overdue',
        },
        {
          title: 'Sắp quá hạn',
          value: stats?.dueSoonCount ?? 0,
          icon: <ClockCircleOutlined className="text-orange-500 dark:text-orange-400" />,
          colorClass: 'bg-orange-50 dark:bg-orange-950/40',
          label: 'còn ≤ 2 ngày đến hạn',
          to: '/workflows/assistant-monitor?filter=due_soon',
        },
        {
          title: 'Hoàn tất tháng này',
          value: stats?.completedThisMonth ?? 0,
          icon: <CheckCircleOutlined className="text-emerald-500 dark:text-emerald-400" />,
          colorClass: 'bg-emerald-50 dark:bg-emerald-950/40',
          label: 'đơn đơn vị đã ký xong trong tháng',
          to: '/workflows/assistant-monitor?filter=completed',
        },
        ...(!showAssistantPending
          ? [
              {
                title: 'Tổng trong phạm vi',
                value: stats?.totalSubmissions ?? 0,
                icon: <FileTextOutlined className="text-blue-600 dark:text-blue-400" />,
                colorClass: 'bg-blue-50 dark:bg-blue-950/40',
                label: 'tất cả đơn thuộc đơn vị theo dõi',
                to: '/workflows/assistant-monitor',
              },
            ]
          : []),
      ]
    : isStaff
      ? [
          {
            title: 'Chờ ký / duyệt',
            value: stats?.pendingApprovals ?? 0,
            icon: <ClockCircleOutlined className="text-amber-600 dark:text-amber-400" />,
            colorClass: 'bg-amber-50 dark:bg-amber-950/40',
            label: 'hồ sơ đang chờ xử lý',
            to: '/workflows/pending',
          },
          {
            title: 'Đã ký / duyệt tháng này',
            value: stats?.completedThisMonth ?? 0,
            icon: <CheckCircleOutlined className="text-emerald-500 dark:text-emerald-400" />,
            colorClass: 'bg-emerald-50 dark:bg-emerald-950/40',
            label: 'hồ sơ đã xử lý trong tháng',
            to: '/workflows/processed?filter=approved',
          },
          {
            title: 'Từ chối / trả về',
            value: stats?.rejectedCount ?? 0,
            icon: <CloseCircleOutlined className="text-rose-500 dark:text-rose-400" />,
            colorClass: 'bg-rose-50 dark:bg-rose-950/40',
            label: 'hồ sơ đã từ chối hoặc trả về',
            to: '/workflows/processed?filter=rejected',
          },
          {
            title: 'Tổng hồ sơ liên quan',
            value: stats?.totalSubmissions ?? 0,
            icon: <FileTextOutlined className="text-blue-600 dark:text-blue-400" />,
            colorClass: 'bg-blue-50 dark:bg-blue-950/40',
            label: 'gồm hồ sơ chờ ký và đã xử lý',
            to: '/workflows/processed',
          },
        ]
      : [
          {
            title: 'Tổng số hồ sơ',
            value: stats?.totalSubmissions ?? 0,
            icon: <FileTextOutlined className="text-blue-600 dark:text-blue-400" />,
            colorClass: 'bg-blue-50 dark:bg-blue-950/40',
            label: 'tất cả hồ sơ trong hệ thống',
            to: '/reports',
          },
          {
            title: 'Hồ sơ chờ duyệt',
            value: stats?.pendingApprovals ?? 0,
            icon: <ClockCircleOutlined className="text-amber-600 dark:text-amber-400" />,
            colorClass: 'bg-amber-50 dark:bg-amber-950/40',
            label: 'đang chờ cán bộ xử lý',
            to: '/workflows/pending',
          },
          {
            title: 'Hoàn tất tháng này',
            value: stats?.completedThisMonth ?? 0,
            icon: <CheckCircleOutlined className="text-emerald-500 dark:text-emerald-400" />,
            colorClass: 'bg-emerald-50 dark:bg-emerald-950/40',
            label: 'hồ sơ đã duyệt trong tháng',
            to: '/reports',
          },
          {
            title: 'Hồ sơ bị từ chối',
            value: stats?.rejectedCount ?? 0,
            icon: <CloseCircleOutlined className="text-rose-500 dark:text-rose-400" />,
            colorClass: 'bg-rose-50 dark:bg-rose-950/40',
            label: 'bị từ chối trong quy trình',
            to: '/reports',
          },
          {
            title: 'Tổng người dùng',
            value: stats?.totalUsers ?? 0,
            icon: <UserOutlined className="text-[var(--app-accent)]" />,
            colorClass: 'bg-[var(--app-accent-soft)]',
            label: 'tài khoản đang hoạt động',
            to: '/users',
          },
        ];

  return (
    <div
      className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 ${
        cards.length === 4 ? 'xl:grid-cols-4' : 'xl:grid-cols-5'
      } gap-5 mb-6 transition-opacity ${
        loading && stats ? 'opacity-70' : ''
      }`}
    >
      {cards.map((stat) => (
        <StatCard key={stat.title} {...stat} />
      ))}
    </div>
  );
}
