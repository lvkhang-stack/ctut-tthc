import React, { useState, useEffect, useCallback } from 'react';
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

    // Notifications state (từ API hồ sơ thật) — tách key theo studentId để tránh lộ trạng thái trên máy dùng chung
    const readStorageKey = studentId ? `readNotifications:${studentId}` : 'readNotifications';
    const [notifications, setNotifications] = useState([]);
    const [readKeys, setReadKeys] = useState([]);
    const [bellOpen, setBellOpen] = useState(false);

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
            if (window.scrollY > 50) {
                setScrolled(true);
            } else {
                setScrolled(false);
            }
        };

        window.addEventListener('scroll', handleScroll);
        return () => window.removeEventListener('scroll', handleScroll);
    }, []);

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

    const handleNavClick = (pageId, e) => {
        e.preventDefault();
        setCurrentPage('home');
        setMenuOpen(false); // Close mobile menu when clicked

        // Wait for render, then scroll to section
        setTimeout(() => {
            const element = document.getElementById(pageId);
            if (element) {
                element.scrollIntoView({ behavior: 'smooth' });
            }
        }, 100);
    };

    const unreadCount = notifications.filter((n) => !readKeys.includes(n.key)).length;

    return (
        <header className={`main-header ${scrolled ? 'scrolled' : ''}`} id="header_6_408">
            <div className="header-container" id="container_6_409">
                {/* Logo & Brand Info */}
                <div
                    className="brand-group"
                    id="brand_6_410"
                    style={{ cursor: 'pointer' }}
                    onClick={() => {
                        setCurrentPage('home');
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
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

                {/* Navigation Bar - Shifted left by placing as sibling of brand-group and header-controls */}
                <nav className={`nav-bar ${menuOpen ? 'show' : ''}`} id="nav_6_418">
                    <ul className="nav-list">
                        <li className="nav-item">
                            <a
                                href="#hero"
                                className={`nav-link ${currentPage === 'home' ? 'active' : ''}`}
                                onClick={(e) => handleNavClick('hero', e)}
                            >
                                Trang chủ
                            </a>
                        </li>
                        <li className="nav-item">
                            <a
                                href="#procedures"
                                className="nav-link"
                                onClick={(e) => handleNavClick('procedures', e)}
                            >
                                Thủ tục
                            </a>
                        </li>
                        <li className="nav-item">
                            <a
                                href="#procedures-guide"
                                className={`nav-link ${currentPage === 'procedures' ? 'active' : ''}`}
                                onClick={(e) => {
                                    e.preventDefault();
                                    setCurrentPage('procedures');
                                    setMenuOpen(false);
                                }}
                            >
                                Quy trình
                            </a>
                        </li>
                        <li className="nav-item">
                            <a
                                href="#guide"
                                className={`nav-link ${currentPage === 'guide' ? 'active' : ''}`}
                                onClick={(e) => {
                                    e.preventDefault();
                                    setCurrentPage('guide');
                                    setMenuOpen(false);
                                }}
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

                                        {/* User profile avatar dropdown */}
                                        <div className="user-profile avatar-only" onClick={toggleDropdown}>
                                            <div className="profile-avatar-col">
                                                <div className="avatar-circle" style={{ overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                                    {avatar ? (
                                                        <img src={avatar} alt="Avatar" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                                    ) : (
                                                        <i className="fa-solid fa-user"></i>
                                                    )}
                                                </div>
                                            </div>
                                            <div className={`profile-dropdown-menu ${dropdownOpen ? 'show' : ''}`}>
                                                <a href="#profile" onClick={(e) => { e.preventDefault(); setCurrentPage('profile'); }}>
                                                    <i className="fa-solid fa-user-gear"></i> Cá nhân
                                                </a>
                                                <a href="#search" onClick={(e) => { e.preventDefault(); setCurrentPage('search'); }}>
                                                    <i className="fa-solid fa-folder-open"></i> Hồ sơ của tôi
                                                </a>
                                                <hr />
                                                <a
                                                    href="#logout"
                                                    onClick={(e) => {
                                                        e.preventDefault();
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
