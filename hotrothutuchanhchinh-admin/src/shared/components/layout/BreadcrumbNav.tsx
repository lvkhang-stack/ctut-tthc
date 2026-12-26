import { Breadcrumb } from 'antd';

import { Link, useLocation } from 'react-router-dom';



const routeLabels: Record<string, string> = {

  dashboard: 'Tổng quan',

  forms: 'Biểu mẫu',
  'bulk-issue': 'Cấp hồ sơ đồng loạt',
  'bulk-import': 'Nhập hồ sơ từ Excel',

  workflows: 'Quy trình',

  pending: 'Hồ sơ chờ xử lý',

  processed: 'Hồ sơ đã xử lý',
  'assistant-monitor': 'Theo dõi đơn đơn vị',

  'document-numbers': 'Sổ số văn bản',

  requests: 'Danh sách yêu cầu',

  notifications: 'Thông báo',

  reports: 'Báo cáo & Thống kê',
  assistant: 'Thống kê đơn vị',

  users: 'Người dùng',

  account: 'Tài khoản',

  settings: 'Cài đặt',

  organization: 'Tổ chức',
  'don-vi': 'Đơn vị',
  'lop-sinh-vien': 'Lớp & Sinh viên',
  quyen: 'Quản lý quyền',

};

const NON_ROUTABLE_PREFIXES = new Set(['workflows', 'organization']);

export function BreadcrumbNav() {

  const location = useLocation();

  const segments = location.pathname.split('/').filter(Boolean);



  const items = [

    { title: <Link to="/dashboard">Trang chủ</Link> },

    ...segments.map((seg, i) => ({

      title:

        i === segments.length - 1 || NON_ROUTABLE_PREFIXES.has(seg) ? (

          routeLabels[seg] ?? seg

        ) : (

          <Link to={`/${segments.slice(0, i + 1).join('/')}`}>

            {routeLabels[seg] ?? seg}

          </Link>

        ),

    })),

  ];



  return <Breadcrumb items={items} className="mb-4" />;

}


