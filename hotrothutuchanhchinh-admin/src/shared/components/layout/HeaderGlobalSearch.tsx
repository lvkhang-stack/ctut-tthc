import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AutoComplete, Button, Empty, Modal, Spin, Input } from 'antd';
import {
  FileTextOutlined,
  FolderOpenOutlined,
  SearchOutlined,
  TeamOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { useAppSelector } from '@/store/hooks';
import { isAdmin, isAssistant, isStaff } from '@/shared/constants/roleGroups';
import { ROLES, ROLE_LABELS, type Role } from '@/shared/constants/roles';
import { getSidebarMenuItems } from '@/shared/constants/menuConfig';
import { organizationApi } from '@/features/organization/services/organizationApi';
import { usersApi } from '@/features/users/services/usersApi';
import { wordTemplatesApi } from '@/features/forms/services/formsApi';
import { workflowsApi } from '@/features/workflows/services/workflowsApi';
import type { SinhVien } from '@/features/organization/types/organization.types';
import type { UserListItem } from '@/features/users/types/users.types';
import type { ImportedForm } from '@/features/forms/types/forms.types';
import type { PendingTask, ProcessedTask } from '@/features/workflows/types/workflows.types';
import { useBreakpoint } from '@/shared/hooks/useBreakpoint';

type SearchKind = 'menu' | 'form' | 'student' | 'user' | 'dossierPending' | 'dossierProcessed';

type SearchHit = {
  key: string;
  kind: SearchKind;
  title: string;
  subtitle?: string;
  path: string;
};

const KIND_META: Record<SearchKind, { label: string; icon: ReactNode }> = {
  menu: { label: 'Điều hướng', icon: <SearchOutlined /> },
  form: { label: 'Biểu mẫu thủ tục', icon: <FileTextOutlined /> },
  student: { label: 'Sinh viên', icon: <TeamOutlined /> },
  user: { label: 'Tài khoản', icon: <UserOutlined /> },
  dossierPending: { label: 'Hồ sơ chờ xử lý', icon: <FolderOpenOutlined /> },
  dossierProcessed: { label: 'Hồ sơ đã xử lý', icon: <FolderOpenOutlined /> },
};

const normalize = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

const matchesQuery = (haystack: string, query: string) => {
  const q = normalize(query);
  if (!q) return false;
  return normalize(haystack).includes(q);
};

const lopIdOf = (sv: SinhVien) =>
  typeof sv.lopId === 'string' ? sv.lopId : sv.lopId?._id || '';

const lopNameOf = (sv: SinhVien) => {
  if (sv.lopHoc) return sv.lopHoc;
  if (typeof sv.lopId === 'object' && sv.lopId?.name) return sv.lopId.name;
  if (typeof sv.lopId === 'object' && sv.lopId?.code) return sv.lopId.code;
  return '';
};

async function runGlobalSearch(query: string, role?: string): Promise<SearchHit[]> {
  const q = query.trim();
  if (q.length < 2) return [];

  const admin = isAdmin(role);
  const staff = isStaff(role);
  const hits: SearchHit[] = [];

  const menuHits = getSidebarMenuItems(role)
    .filter((item) => matchesQuery(`${item.label} ${item.key}`, q))
    .slice(0, 5)
    .map((item) => ({
      key: `menu-${item.key}`,
      kind: 'menu' as const,
      title: item.label,
      subtitle: 'Đi tới chức năng',
      path: item.key,
    }));
  hits.push(...menuHits);

  const tasks: Array<Promise<void>> = [];

  if (admin) {
    tasks.push(
      (async () => {
        const [svRes, userRes, formRes] = await Promise.allSettled([
          organizationApi.sinhViens.list({ search: q, limit: 8, isActive: 'all' }),
          usersApi.getAll({ search: q, limit: 8 }),
          wordTemplatesApi.list(),
        ]);

        if (svRes.status === 'fulfilled') {
          const students = svRes.value.data.data || [];
          hits.push(
            ...students.map((sv) => {
              const lopId = lopIdOf(sv);
              const params = new URLSearchParams();
              if (lopId) params.set('lopId', lopId);
              params.set('q', sv.maSV || q);
              return {
                key: `student-${sv._id}`,
                kind: 'student' as const,
                title: `${sv.maSV} — ${sv.fullName}`,
                subtitle: lopNameOf(sv) || sv.email || 'Sinh viên',
                path: `/organization/lop-sinh-vien?${params.toString()}`,
              };
            }),
          );
        }

        if (userRes.status === 'fulfilled') {
          const users = (userRes.value.data.data || []) as UserListItem[];
          hits.push(
            ...users.slice(0, 8).map((u) => ({
              key: `user-${u._id}`,
              kind: 'user' as const,
              title: u.fullName,
              subtitle: [u.email, u.studentId, ROLE_LABELS[u.role as Role] || u.role].filter(Boolean).join(' · '),
              path: `/users?search=${encodeURIComponent(u.email || u.studentId || u.fullName || q)}`,
            })),
          );
        }

        if (formRes.status === 'fulfilled') {
          const forms = (formRes.value.data.data || []) as ImportedForm[];
          hits.push(
            ...forms
              .filter((f) => matchesQuery(`${f.tenDon} ${f.description || ''}`, q))
              .slice(0, 8)
              .map((f) => ({
                key: `form-${f._id}`,
                kind: 'form' as const,
                title: f.tenDon,
                subtitle: f.isActive === false ? 'Tạm ngưng' : 'Đang áp dụng',
                path: `/forms?q=${encodeURIComponent(f.tenDon)}`,
              })),
          );
        }
      })(),
    );
  }

  const canSearchPending =
    (staff && !isAssistant(role)) || role === ROLES.PHONG_ASSISTANT;
  const canSearchProcessed =
    (staff && !isAssistant(role)) || role === ROLES.PHONG_ASSISTANT;

  if (canSearchPending || canSearchProcessed) {
    tasks.push(
      (async () => {
        const [pendingRes, processedRes] = await Promise.allSettled([
          canSearchPending ? workflowsApi.getPending() : Promise.reject(new Error('skip')),
          canSearchProcessed ? workflowsApi.getProcessed() : Promise.reject(new Error('skip')),
        ]);

        const dossierEntries: Array<{
          task: PendingTask | ProcessedTask;
          targetPath: string;
          kind: 'dossierPending' | 'dossierProcessed';
        }> = [];
        if (pendingRes.status === 'fulfilled') {
          (pendingRes.value.data.data || []).forEach((task) =>
            dossierEntries.push({ task, targetPath: '/workflows/pending', kind: 'dossierPending' }),
          );
        }
        if (processedRes.status === 'fulfilled') {
          (processedRes.value.data.data || []).forEach((task) =>
            dossierEntries.push({ task, targetPath: '/workflows/processed', kind: 'dossierProcessed' }),
          );
        }

        const filtered = dossierEntries
          .filter(({ task: t }) => {
            const docNo = 'documentNumber' in t ? t.documentNumber || '' : '';
            const stepText = 'currentStepName' in t ? t.currentStepName || t.currentStep : t.currentStep;
            return matchesQuery(
              `${t.submissionCode} ${t.studentCode || ''} ${docNo} ${t.formName} ${t.submittedBy} ${stepText} ${t.batchId || ''}`,
              q,
            );
          })
          .slice(0, 8);

        hits.push(
          ...filtered.map(({ task: t, targetPath, kind }) => {
            const docNo = 'documentNumber' in t && t.documentNumber ? ` · Số: ${t.documentNumber}` : '';
            const stepText =
              kind === 'dossierProcessed' && 'myAction' in t
                ? t.myAction
                : t.currentStep;
            return {
              key: `dossier-${targetPath}-${t.submissionId}`,
              kind,
              title: `${t.submissionCode} — ${t.formName}`,
              subtitle: `${t.submittedBy}${t.studentCode ? ` (${t.studentCode})` : ''}${docNo} · ${stepText}`,
              path: `${targetPath}?q=${encodeURIComponent(t.submissionCode || q)}`,
            };
          }),
        );
      })(),
    );
  }

  await Promise.all(tasks);

  const order: SearchKind[] = [
    'menu',
    'dossierPending',
    'dossierProcessed',
    'form',
    'student',
    'user',
  ];
  hits.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
  return hits.slice(0, 24);
}

type HeaderGlobalSearchProps = {
  /** @deprecated — tự nhận theo breakpoint */
  compact?: boolean;
};

export function HeaderGlobalSearch(_props: HeaderGlobalSearchProps = {}) {
  const navigate = useNavigate();
  const { user } = useAppSelector((state) => state.auth);
  const { isMobile } = useBreakpoint();
  const inputRef = useRef<any>(null);

  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [loading, setLoading] = useState(false);
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query.trim()), 320);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    let cancelled = false;
    if (debounced.length < 2) {
      setHits([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    runGlobalSearch(debounced, user?.role)
      .then((results) => {
        if (!cancelled) setHits(results);
      })
      .catch(() => {
        if (!cancelled) setHits([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [debounced, user?.role]);

  const focusSearch = useCallback(() => {
    if (isMobile) {
      setModalOpen(true);
      return;
    }
    setDropdownOpen(true);
    requestAnimationFrame(() => inputRef.current?.focus?.());
  }, [isMobile]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        focusSearch();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [focusSearch]);

  const goToHit = useCallback(
    (hit?: SearchHit) => {
      if (!hit) return;
      setDropdownOpen(false);
      setModalOpen(false);
      setQuery('');
      setHits([]);
      navigate(hit.path);
    },
    [navigate],
  );

  const options = useMemo(
    () =>
      hits.map((hit) => ({
        value: hit.key,
        label: (
          <div className="flex items-start gap-2 py-1">
            <span className="mt-0.5 text-[var(--app-accent)]">{KIND_META[hit.kind].icon}</span>
            <div className="min-w-0 flex-1">
              <div className="text-xs text-[var(--app-text-muted)] mb-0.5">
                {KIND_META[hit.kind].label}
              </div>
              <div className="font-medium text-[var(--app-text)] truncate">{hit.title}</div>
              {hit.subtitle ? (
                <div className="text-xs text-[var(--app-text-muted)] truncate">{hit.subtitle}</div>
              ) : null}
            </div>
          </div>
        ),
      })),
    [hits],
  );

  const searchField = (
    <AutoComplete
      className="w-full"
      options={options}
      open={dropdownOpen && debounced.length >= 2}
      onDropdownVisibleChange={setDropdownOpen}
      value={query}
      onChange={(value) => {
        // Khi chọn option, value là key — bỏ qua, onSelect sẽ điều hướng
        if (hits.some((h) => h.key === value)) return;
        setQuery(value);
      }}
      onSelect={(key) => goToHit(hits.find((h) => h.key === key))}
      notFoundContent={
        loading ? (
          <div className="py-4 text-center">
            <Spin size="small" />
          </div>
        ) : debounced.length >= 2 ? (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có kết quả" />
        ) : null
      }
    >
      <Input
        ref={inputRef}
        prefix={<SearchOutlined className="text-slate-400 mr-1" />}
        suffix={
          <span className="text-[10px] font-semibold bg-[var(--app-bg)] px-1.5 py-0.5 rounded border border-[var(--app-border)] text-[var(--app-text-muted)] select-none hidden lg:inline">
            Ctrl K
          </span>
        }
        placeholder={
          isAdmin(user?.role)
            ? 'Tìm chức năng, biểu mẫu, sinh viên, tài khoản…'
            : 'Tìm chức năng, mã hồ sơ, MSSV, họ tên…'
        }
        className="rounded-lg"
        allowClear
        onPressEnter={() => {
          if (hits[0]) goToHit(hits[0]);
        }}
      />
    </AutoComplete>
  );

  if (isMobile) {
    return (
      <>
        <Button
          type="text"
          icon={<SearchOutlined className="text-lg" />}
          onClick={() => setModalOpen(true)}
          className="!w-10 !h-10 flex items-center justify-center"
          aria-label="Tìm kiếm"
        />
        <Modal
          open={modalOpen}
          onCancel={() => setModalOpen(false)}
          footer={null}
          title="Tìm kiếm"
          destroyOnClose
        >
          {searchField}
          <p className="text-xs text-[var(--app-text-muted)] mt-3 mb-0">
            {isAdmin(user?.role)
              ? 'Nhập ít nhất 2 ký tự để tìm chức năng, biểu mẫu, sinh viên hoặc tài khoản.'
              : 'Nhập ít nhất 2 ký tự để tìm chức năng, mã hồ sơ, MSSV hoặc họ tên sinh viên.'}
          </p>
        </Modal>
      </>
    );
  }

  return searchField;
}
