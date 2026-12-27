import React, { useState, useEffect, useCallback, useRef } from 'react';
import { submissionsApi } from '../services/submissionsApi';
import { useBranding } from '../constants/branding';

const mapSubmissionToNotification = (item) => {
    const type = String(item.tenDon || 'Hồ sơ').replace(/\.pdf$/i, '');
    const status = item.progress?.statusDisplay || '';
    const trangThai = item.trangThai;
    let message = `Yêu cầu "${type}" của bạn đã được tiếp nhận và đang chờ xử lý.`;
    let icon = 'fa-clock';
    let color = '#f59e0b';

    if (trangThai === 'da_duyet') {
        message = `Yêu cầu "${type}" của bạn đã được phê duyệt thành công.`;
        icon = 'fa-circle-check';
        color = '#10b981';
    } else if (trangThai === 'tu_choi') {
        message = `Yêu cầu "${type}" của bạn đã bị từ chối.`;
        icon = 'fa-circle-xmark';
        color = '#ef4444';
    } else if (trangThai === 'da_huy') {
        message = `Yêu cầu "${type}" đã được rút.`;
        icon = 'fa-ban';
        color = '#64748b';
    } else if (trangThai === 'nhap') {
        message = `Yêu cầu "${type}" đã được trả về để bạn chỉnh sửa và nộp lại.`;
        icon = 'fa-rotate-left';
        color = '#3b82f6';
    } else if (trangThai === 'tre_han') {
        message = `Yêu cầu "${type}" đang trễ hạn xử lý${item.progress?.currentStepName ? ` (${item.progress.currentStepName})` : ''}.`;
        icon = 'fa-triangle-exclamation';
        color = '#ef4444';
    } else if (status) {
        message = `Yêu cầu "${type}": ${status}.`;
    }

    const updatedAt = item.updatedAt || item.createdAt;
    return {
        id: item._id,
        key: `${item._id}:${trangThai}:${updatedAt || ''}`,
        title: type,
        message,
        status: status || trangThai,
        time: updatedAt ? new Date(updatedAt).toLocaleString('vi-VN') : '',
        icon,
        color,
    };
};

export default function Header({
    studentId,
    studentUser,
    onLogout,
    currentPage,
    setCurrentPage,
    setSelectedSubmissionId,
    showConfirm,
}) {
    const branding = useBranding();
    const [dropdownOpen, setDropdownOpen] = useState(false);
    const [menuOpen, setMenuOpen] = useState(false);
    const [scrolled, setScrolled] = useState(false);
    const [homeSection, setHomeSection] = useState('hero');
    const manualScrollUntilRef = useRef(0);

    // Notifications state (từ API hồ sơ thật) — tách key theo studentId để tránh lộ trạng thái trên máy dùng chung
    const readStorageKey = studentId ? `readNotifications:${studentId}` : 'readNotifications';
    const [notifications, setNotifications] = useState([]);
    const [readKeys, setReadKeys] = useState([]);
    const [bellOpen, setBellOpen] = useState(false);

    const displayName = (studentUser?.fullName || studentUser?.name || '').trim() || studentId || 'Sinh viên';
    const displayCode = (studentUser?.studentId || (!String(studentId || '').includes('@') ? studentId : '') || '').trim();
    const displayEmail = (studentUser?.email || (String(studentId || '').includes('@') ? studentId : '') || '').trim();
    const avatarInitial = (() => {
        const parts = displayName.trim().split(/\s+/).filter(Boolean);
        return parts.length > 0 ? parts[parts.length - 1].charAt(0).toUpperCase() : 'S';
    })();

    useEffect(() => {
        try {
            const stored = localStorage.getItem(readStorageKey);
            const parsed = stored ? JSON.parse(stored) : [];
            setReadKeys(Array.isArray(parsed) ? parsed : []);
        } catch {
            setReadKeys([]);
        }
    }, [readStorageKey]);

    const avatar = studentUser?.avatar || null;

    const loadNotifications = useCallback(async () => {
        if (!studentId) {
            setNotifications([]);
            return;
        }
        try {
            const result = await submissionsApi.listMine({ page: 1, limit: 10 });
            const list = Array.isArray(result?.data) ? result.data : [];
            setNotifications(list.map(mapSubmissionToNotification));
        } catch {
            // Bỏ qua lỗi mạng tạm thời trên thanh header
        }
    }, [studentId]);

    useEffect(() => {
        void loadNotifications();
    }, [loadNotifications, currentPage]);

    useEffect(() => {
        const handleScroll = () => {
            setScrolled(window.scrollY > 50);

            if (currentPage !== 'home') return;
            if (Date.now() < manualScrollUntilRef.current) return;

            const proceduresEl = document.getElementById('procedures');
            if (proceduresEl) {
                const rect = proceduresEl.getBoundingClientRect();
                setHomeSection(rect.top <= 160 ? 'procedures' : 'hero');
            }
        };

        handleScroll();
        window.addEventListener('scroll', handleScroll, { passive: true });
        return () => window.removeEventListener('scroll', handleScroll);
    }, [currentPage]);

    useEffect(() => {
        if (currentPage !== 'home') {
            setHomeSection('hero');
        }
    }, [currentPage]);

    const toggleDropdown = (e) => {
        e.stopPropagation();
        setDropdownOpen(!dropdownOpen);
        setBellOpen(false);
        setMenuOpen(false);
    };

    const toggleBell = (e) => {
        e.stopPropagation();
        setBellOpen(!bellOpen);
        setDropdownOpen(false);
        setMenuOpen(false);
    };

    const handleNotificationClick = (notif) => {
        if (!readKeys.includes(notif.key)) {
            const updated = [...readKeys, notif.key].slice(-100);
            setReadKeys(updated);
            localStorage.setItem(readStorageKey, JSON.stringify(updated));
        }
        setBellOpen(false);
        setSelectedSubmissionId?.(notif.id);
        setCurrentPage('submission');
    };

    const handleMarkAllRead = () => {
        const allKeys = Array.from(new Set([...readKeys, ...notifications.map((n) => n.key)])).slice(-100);
        setReadKeys(allKeys);
        localStorage.setItem(readStorageKey, JSON.stringify(allKeys));
    };

    // Close dropdowns & mobile menu on click outside / Escape
    useEffect(() => {
        const closeDropdowns = () => {
            setDropdownOpen(false);
            setBellOpen(false);
            setMenuOpen(false);
        };
        const onKeyDown = (e) => {
            if (e.key === 'Escape') closeDropdowns();
        };
        document.addEventListener('click', closeDropdowns);
        window.addEventListener('keydown', onKeyDown);
        return () => {
            document.removeEventListener('click', closeDropdowns);
            window.removeEventListener('keydown', onKeyDown);
        };
    }, []);

    const handleNavClick = (sectionId, e) => {
        e.preventDefault();
        manualScrollUntilRef.current = Date.now() + 800;
        setHomeSection(sectionId === 'procedures' ? 'procedures' : 'hero');
        setMenuOpen(false);
        setDropdownOpen(false);
        setBellOpen(false);

        const scrollToTarget = () => {
            if (sectionId === 'hero') {
                window.scrollTo({ top: 0, behavior: 'smooth' });
                return;
            }
            const element = document.getElementById(sectionId);
            if (element) {
                element.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
        };

        if (currentPage !== 'home') {
            setCurrentPage('home');
            setTimeout(scrollToTarget, 120);
        } else {
            scrollToTarget();
        }
    };

    const handlePageTabClick = (page, e) => {
        e.preventDefault();
        setCurrentPage(page);
        setMenuOpen(false);
        setDropdownOpen(false);
        setBellOpen(false);
    };

    const isHomeActive = currentPage === 'home' && homeSection === 'hero';
    const isProceduresActive =
        (currentPage === 'home' && homeSection === 'procedures') || currentPage === 'detail';
    const isMyRecordsActive = currentPage === 'search' || currentPage === 'submission';
    const isWorkflowActive = currentPage === 'procedures';
    const isGuideActive = currentPage === 'guide' || currentPage === 'faq';

    const unreadCount = notifications.filter((n) => !readKeys.includes(n.key)).length;

    return (
        <header className={`main-header ${scrolled ? 'scrolled' : ''}`} id="header_6_408">
            <div className="header-container" id="container_6_409">
                {/* Logo & Brand Info */}
                <div
                    className="brand-group"
                    id="brand_6_410"
                    style={{ cursor: 'pointer' }}
                    onClick={(e) => handleNavClick('hero', e)}
                >
                    <div className="logo-wrapper" id="logo_6_411">
                        <img
                            src={`${import.meta.env.BASE_URL}assets/images/logo-truong-removebg-preview.png`}
                            alt="CTUT Logo"
                            className="logo-img"
                        />
                    </div>
                    <div className="brand-text" id="text_6_412">
                        <div className="brand-title" id="title_6_414">{branding.unitShort}</div>
                        <span className="brand-subtitle" id="subtitle_6_416">{branding.portalSubtitle}</span>
                    </div>
                </div>

                {/* Navigation Bar */}
                <nav className={`nav-bar ${menuOpen ? 'show' : ''}`} id="nav_6_418" aria-label="Điều hướng chính">
                    <ul className="nav-list">
                        <li className="nav-item">
                            <a
                                href="#hero"
                                className={`nav-link ${isHomeActive ? 'active' : ''}`}
                                aria-current={isHomeActive ? 'page' : undefined}
                                onClick={(e) => handleNavClick('hero', e)}
                            >
                                Trang chủ
                            </a>
                        </li>
                        <li className="nav-item">
                            <a
                                href="#procedures"
                                className={`nav-link ${isProceduresActive ? 'active' : ''}`}
                                aria-current={isProceduresActive ? 'page' : undefined}
                                onClick={(e) => handleNavClick('procedures', e)}
                            >
                                Thủ tục
                            </a>
                        </li>
                        {studentId && (
                            <li className="nav-item">
                                <a
                                    href="#search"
                                    className={`nav-link ${isMyRecordsActive ? 'active' : ''}`}
                                    aria-current={isMyRecordsActive ? 'page' : undefined}
                                    onClick={(e) => handlePageTabClick('search', e)}
                                >
                                    Hồ sơ của tôi
                                </a>
                            </li>
                        )}
                        <li className="nav-item">
                            <a
                                href="#procedures-guide"
                                className={`nav-link ${isWorkflowActive ? 'active' : ''}`}
                                aria-current={isWorkflowActive ? 'page' : undefined}
                                onClick={(e) => handlePageTabClick('procedures', e)}
                            >
                                Quy trình
                            </a>
                        </li>
                        <li className="nav-item">
                            <a
                                href="#guide"
                                className={`nav-link ${isGuideActive ? 'active' : ''}`}
                                aria-current={isGuideActive ? 'page' : undefined}
                                onClick={(e) => handlePageTabClick('guide', e)}
                            >
                                Hướng dẫn
                            </a>
                        </li>
                    </ul>
                </nav>

                {/* Header controls (including User Profile avatar & notifications) */}
                <div className="header-controls" id="controls_6_417">
                    <div className="btn-group" id="btn_group_6_427">
                        {studentId ? (
                                    <div className="header-user-section">
                                        {/* Notifications bell */}
                                        <div className="notifications-container" onClick={(e) => e.stopPropagation()}>
                                            <button className="bell-btn" onClick={toggleBell} aria-label="Thông báo" title="Thông báo">
                                                <i className="fa-regular fa-bell"></i>
                                                {unreadCount > 0 && <span className="bell-badge">{unreadCount}</span>}
                                            </button>

                                            <div className={`notifications-dropdown ${bellOpen ? 'show' : ''}`}>
                                                <div className="notifications-header">
                                                    <h3>Thông báo</h3>
                                                    {unreadCount > 0 && (
                                                        <button className="mark-all-read-btn" onClick={handleMarkAllRead}>
                                                            Đánh dấu tất cả đã đọc
                                                        </button>
                                                    )}
                                                </div>
                                                <div className="notifications-list">
                                                    {notifications.length > 0 ? (
                                                        notifications.map((notif) => {
                                                            const isUnread = !readKeys.includes(notif.key);
                                                            return (
                                                                <div
                                                                    key={notif.key}
                                                                    className={`notification-item ${isUnread ? 'unread' : ''}`}
                                                                    onClick={() => handleNotificationClick(notif)}
                                                                >
                                                                    <div className="notification-icon-wrapper" style={{ color: notif.color }}>
                                                                        <i className={`fa-solid ${notif.icon}`}></i>
                                                                    </div>
                                                                    <div className="notification-content">
                                                                        <span className="notification-title">{notif.title}</span>
                                                                        <span className="notification-msg">{notif.message}</span>
                                                                        <span className="notification-time">{notif.time}</span>
                                                                    </div>
                                                                    {isUnread && <div className="notification-unread-dot"></div>}
                                                                </div>
                                                            );
                                                        })
                                                    ) : (
                                                        <div className="notifications-empty">
                                                            <i className="fa-regular fa-bell-slash"></i>
                                                            <span>Không có thông báo nào</span>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        </div>

                                        {/* User profile pill & dropdown */}
                                        <div
                                            className={`user-profile header-user-pill ${dropdownOpen ? 'open' : ''}`}
                                            onClick={toggleDropdown}
                                            title={`${displayName}${displayCode ? ` (${displayCode})` : ''}`}
                                        >
                                            <div className="profile-avatar-col">
                                                <div className="avatar-circle" style={{ overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                                    {avatar ? (
                                                        <img src={avatar} alt={displayName} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                                    ) : (
                                                        <span className="avatar-initial">{avatarInitial}</span>
                                                    )}
                                                </div>
                                                <div className="header-user-meta">
                                                    <span className="header-user-name">{displayName}</span>
                                                    {(displayCode || displayEmail) && (
                                                        <span className="header-user-sub">{displayCode || displayEmail}</span>
                                                    )}
                                                </div>
                                                <i className={`fa-solid fa-chevron-down header-user-caret ${dropdownOpen ? 'rotated' : ''}`} aria-hidden="true"></i>
                                            </div>
                                            <div className={`profile-dropdown-menu ${dropdownOpen ? 'show' : ''}`} onClick={(e) => e.stopPropagation()}>
                                                <div className="profile-dropdown-header">
                                                    <div className="profile-dropdown-name">{displayName}</div>
                                                    {displayCode && (
                                                        <div className="profile-dropdown-code">MSSV: {displayCode}</div>
                                                    )}
                                                    {displayEmail && (
                                                        <div className="profile-dropdown-email">{displayEmail}</div>
                                                    )}
                                                </div>
                                                <hr />
                                                <a
                                                    href="#profile"
                                                    className={currentPage === 'profile' ? 'active' : ''}
                                                    onClick={(e) => handlePageTabClick('profile', e)}
                                                >
                                                    <i className="fa-solid fa-user-gear"></i> Thông tin cá nhân
                                                </a>
                                                <a
                                                    href="#search"
                                                    className={isMyRecordsActive ? 'active' : ''}
                                                    onClick={(e) => handlePageTabClick('search', e)}
                                                >
                                                    <i className="fa-solid fa-folder-open"></i> Hồ sơ của tôi
                                                </a>
                                                <hr />
                                                <a
                                                    href="#logout"
                                                    onClick={(e) => {
                                                        e.preventDefault();
                                                        setDropdownOpen(false);
                                                        showConfirm(
                                                            "Đăng xuất",
                                                            "Xác nhận đăng xuất khỏi tài khoản sinh viên hiện tại?",
                                                            onLogout,
                                                            null,
                                                            "warning",
                                                            "Đăng xuất",
                                                            "Hủy bỏ"
                                                        );
                                                    }}
                                                    className="logout-link"
                                                >
                                                    <i className="fa-solid fa-right-from-bracket"></i> Đăng xuất
                                                </a>
                                            </div>
                                        </div>
                                    </div>
                        ) : (
                            <a
                                href="#login"
                                className="btn btn-primary btn-login"
                                id="btn_145:604"
                                onClick={(e) => { e.preventDefault(); setCurrentPage('login'); }}
                            >
                                Đăng nhập
                            </a>
                        )}
                    </div>
                </div>

                {/* Mobile Menu Toggle Button (Square rounded menu button) */}
                <button
                    type="button"
                    className={`mobile-menu-toggle ${menuOpen ? 'active' : ''}`}
                    onClick={(e) => {
                        e.stopPropagation();
                        setMenuOpen(!menuOpen);
                        setBellOpen(false);
                        setDropdownOpen(false);
                    }}
                    aria-label="Mở/đóng menu điều hướng"
                >
                    <i className={`fa-solid ${menuOpen ? 'fa-xmark' : 'fa-bars'}`}></i>
                </button>
            </div>
        </header>
    );
}
