import React, { useState, useEffect, useRef, useCallback } from 'react';
import Header from './components/Header';
import Footer from './components/Footer';
import Home from './pages/Home';
import Login from './pages/Login';
import ForceChangePassword from './pages/ForceChangePassword';
import Search from './pages/Search';
import Detail from './pages/Detail';
import SubmissionProgress from './pages/SubmissionProgress';
import Profile from './pages/Profile';
import VerifyDocument from './pages/VerifyDocument';
import CustomModal from './components/CustomModal';
import { authApi } from './services/authApi';
import { tokenStorage } from './services/tokenStorage';
import { tabSession } from './services/tabSession';

// Footer navigation page components
import Procedures from './nav-footer/Procedures';
import Guide from './nav-footer/Guide';
import Faq from './nav-footer/Faq';
import BugReport from './nav-footer/BugReport';
import Privacy from './nav-footer/Privacy';
import Terms from './nav-footer/Terms';
import ChatbotWidget from './components/ChatbotWidget';
import { API_BASE_URL } from './services/http';

const PUBLIC_STANDALONE_PAGES = new Set(['verify', 'privacy', 'terms']);

const VALID_PAGES = new Set([
    'home',
    'login',
    'force-password',
    'search',
    'detail',
    'submission',
    'profile',
    'procedures',
    'guide',
    'faq',
    'report',
    'privacy',
    'terms',
    'verify',
]);

const parseInitialRoute = () => {
    // Hỗ trợ đường dẫn sạch /verify/:token, /privacy và /terms (truy cập công khai không cần đăng nhập)
    const cleanPath = (typeof window !== 'undefined' ? window.location.pathname : '')
        .replace(/^\/+|\/+$/g, '');
    const lowerPath = cleanPath.toLowerCase();
    if (lowerPath === 'privacy' || lowerPath === 'terms') {
        return { page: lowerPath, recordId: null, submissionId: null, verifyToken: null };
    }
    if (lowerPath.startsWith('verify/')) {
        const token = decodeURIComponent(cleanPath.slice('verify/'.length).split('/')[0] || '');
        return { page: 'verify', recordId: null, submissionId: null, verifyToken: token || null };
    }

    try {
        const stored = tabSession.get('studentUser');
        const user = stored ? JSON.parse(stored) : null;
        if (user?.mustChangePassword) {
            return { page: 'force-password', recordId: null, submissionId: null, verifyToken: null };
        }
    } catch {
        /* ignore */
    }
    const rawHash = (typeof window !== 'undefined' ? window.location.hash : '').replace(/^#/, '');
    if (!rawHash) return { page: 'home', recordId: null, submissionId: null, verifyToken: null };
    const [rawPage, param] = rawHash.split('/');
    if (!VALID_PAGES.has(rawPage)) return { page: 'home', recordId: null, submissionId: null, verifyToken: null };
    if (rawPage === 'verify' && param) {
        return { page: 'verify', recordId: null, submissionId: null, verifyToken: decodeURIComponent(param) };
    }
    if (rawPage === 'detail' && param) {
        return { page: 'detail', recordId: decodeURIComponent(param), submissionId: null, verifyToken: null };
    }
    if (rawPage === 'submission' && param) {
        return { page: 'submission', recordId: null, submissionId: decodeURIComponent(param), verifyToken: null };
    }
    if (rawPage === 'detail' || rawPage === 'submission' || rawPage === 'verify') {
        return { page: 'search', recordId: null, submissionId: null, verifyToken: null };
    }
    return { page: rawPage, recordId: null, submissionId: null, verifyToken: null };
};

export default function App() {
    // Session states
    const [studentUser, setStudentUser] = useState(() => {
        try {
            const stored = tabSession.get('studentUser');
            return stored ? JSON.parse(stored) : null;
        } catch {
            tabSession.remove('studentUser');
            return null;
        }
    });
    const [studentId, setStudentId] = useState(() => tabSession.get('studentId'));
    const [studentEmail, setStudentEmail] = useState(() => tabSession.get('studentEmail'));

    // Page routing state
    const [currentPage, setCurrentPageState] = useState(() => parseInitialRoute().page);
    const [selectedRecordId, setSelectedRecordId] = useState(() => parseInitialRoute().recordId);
    const [selectedSubmissionId, setSelectedSubmissionId] = useState(() => parseInitialRoute().submissionId);
    const [verifyToken, setVerifyToken] = useState(() => parseInitialRoute().verifyToken);
    const skipHistoryRef = useRef(false);
    const historyReadyRef = useRef(false);

    const applyHistoryState = useCallback((state) => {
        if (!state?.page) return;
        skipHistoryRef.current = true;
        setCurrentPageState(state.page);
        setSelectedRecordId(state.recordId ?? null);
        setSelectedSubmissionId(state.submissionId ?? null);
        setVerifyToken(state.verifyToken ?? null);
    }, []);

    const setCurrentPage = useCallback((page) => {
        setCurrentPageState(page);
    }, []);

    // Đồng bộ điều hướng SPA với history trình duyệt (nút Back không thoát ra Google)
    useEffect(() => {
        const state = {
            app: true,
            page: currentPage,
            recordId: selectedRecordId,
            submissionId: selectedSubmissionId,
            verifyToken,
        };
        const urlTarget =
            currentPage === 'verify' && verifyToken
                ? `/verify/${encodeURIComponent(verifyToken)}`
                : currentPage === 'privacy'
                  ? '/privacy'
                  : currentPage === 'terms'
                    ? '/terms'
                    : currentPage === 'detail' && selectedRecordId
                      ? `/#detail/${selectedRecordId}`
                      : currentPage === 'submission' && selectedSubmissionId
                        ? `/#submission/${selectedSubmissionId}`
                        : `/#${currentPage}`;

        if (skipHistoryRef.current) {
            skipHistoryRef.current = false;
            window.history.replaceState(state, '', urlTarget);
            return;
        }

        if (!historyReadyRef.current) {
            historyReadyRef.current = true;
            // replace entry hiện tại + push thêm 1 tầng để lần Back đầu vẫn ở trong app
            window.history.replaceState(state, '', urlTarget);
            window.history.pushState(state, '', urlTarget);
            return;
        }

        window.history.pushState(state, '', urlTarget);
    }, [currentPage, selectedRecordId, selectedSubmissionId, verifyToken]);

    useEffect(() => {
        const onPopState = (event) => {
            const state = event.state;
            if (state?.app && state.page) {
                applyHistoryState(state);
                return;
            }
            // Back ra ngoài (vd. tab Google) → giữ trong app ở trang hiện tại
            const stay = {
                app: true,
                page: currentPage,
                recordId: selectedRecordId,
                submissionId: selectedSubmissionId,
                verifyToken,
            };
            const urlTarget =
                currentPage === 'verify' && verifyToken
                    ? `/verify/${encodeURIComponent(verifyToken)}`
                    : currentPage === 'detail' && selectedRecordId
                      ? `/#detail/${selectedRecordId}`
                      : currentPage === 'submission' && selectedSubmissionId
                        ? `/#submission/${selectedSubmissionId}`
                        : `/#${currentPage}`;
            skipHistoryRef.current = true;
            window.history.pushState(stay, '', urlTarget);
        };
        window.addEventListener('popstate', onPopState);
        return () => window.removeEventListener('popstate', onPopState);
    }, [applyHistoryState, currentPage, selectedRecordId, selectedSubmissionId, verifyToken]);


    // Custom Modal config state
    const [modalConfig, setModalConfig] = useState({
        isOpen: false,
        type: 'info',
        title: '',
        message: '',
        confirmText: '',
        cancelText: '',
        onConfirm: null,
        onCancel: null
    });
    const [serverWarming, setServerWarming] = useState(false);

    // Ping BE early; show notice if Render free tier is waking up (>3s).
    useEffect(() => {
        let cancelled = false;
        let slowTimer = null;
        const controller = new AbortController();

        slowTimer = setTimeout(() => {
            if (!cancelled) setServerWarming(true);
        }, 3000);

        fetch(`${API_BASE_URL}/health`, { signal: controller.signal })
            .then(() => {
                if (!cancelled) setServerWarming(false);
            })
            .catch(() => {
                // Keep banner while waking / offline
            })
            .finally(() => {
                if (slowTimer) clearTimeout(slowTimer);
            });

        return () => {
            cancelled = true;
            if (slowTimer) clearTimeout(slowTimer);
            controller.abort();
        };
    }, []);

    // Modal helpers (useCallback để scroll/re-render App không reset form trong Detail)
    const showAlert = useCallback((title, message, type = 'info', onConfirm = null) => {
        setModalConfig({
            isOpen: true,
            type,
            title,
            message,
            confirmText: 'Đồng ý',
            cancelText: null,
            onConfirm: () => {
                setModalConfig(prev => ({ ...prev, isOpen: false }));
                if (onConfirm) onConfirm();
            },
            onCancel: null
        });
    }, []);

    const showConfirm = useCallback((title, message, onConfirm, onCancel = null, type = 'warning', confirmText = 'Xác nhận', cancelText = 'Hủy bỏ') => {
        setModalConfig({
            isOpen: true,
            type,
            title,
            message,
            confirmText,
            cancelText,
            onConfirm: () => {
                setModalConfig(prev => ({ ...prev, isOpen: false }));
                if (onConfirm) onConfirm();
            },
            onCancel: () => {
                setModalConfig(prev => ({ ...prev, isOpen: false }));
                if (onCancel) onCancel();
            }
        });
    }, []);

    // Đồng bộ React state khi http.js clearSession() kích hoạt do hết hạn token
    useEffect(() => {
        const handleSessionExpired = () => {
            setStudentUser(null);
            setStudentId(null);
            setStudentEmail(null);
        };
        window.addEventListener('student-session-expired', handleSessionExpired);
        return () => window.removeEventListener('student-session-expired', handleSessionExpired);
    }, []);

    // Scroll to top visibility & actions
    const [showScrollTop, setShowScrollTop] = useState(false);

    useEffect(() => {
        const handleScrollVisibility = () => {
            if (window.scrollY > 300) {
                setShowScrollTop(true);
            } else {
                setShowScrollTop(false);
            }
        };

        window.addEventListener('scroll', handleScrollVisibility);
        return () => window.removeEventListener('scroll', handleScrollVisibility);
    }, []);

    const scrollToTop = () => {
        window.scrollTo({
            top: 0,
            behavior: 'smooth'
        });
    };

    // Auto scroll to top on page change
    useEffect(() => {
        window.scrollTo(0, 0);
    }, [currentPage]);

    // Khôi phục / làm mới phiên đăng nhập khi mở app
    useEffect(() => {
        let cancelled = false;
        const isPublicStandalone = PUBLIC_STANDALONE_PAGES.has(parseInitialRoute().page);
        const hasToken = Boolean(tokenStorage.getAccessToken() || tokenStorage.getRefreshToken());
        if (!hasToken) {
            // Có UI user cũ nhưng không còn token → xóa session giả (không đá khỏi trang công khai /verify/:token)
            if (studentUser || studentId) {
                tabSession.remove('studentUser');
                tabSession.remove('studentId');
                tabSession.remove('studentEmail');
                setStudentUser(null);
                setStudentId(null);
                setStudentEmail(null);
                if (!isPublicStandalone) {
                    setCurrentPageState('home');
                }
            }
            return undefined;
        }

        authApi
            .ensureValidSession()
            .then(({ user }) => {
                if (cancelled) return;
                setStudentUser(user);
                setStudentId(user.studentId || user.email);
                setStudentEmail(user.email);
                tabSession.set('studentUser', JSON.stringify(user));
                tabSession.set('studentId', user.studentId || user.email);
                tabSession.set('studentEmail', user.email);
                if (user.mustChangePassword && !isPublicStandalone) {
                    setCurrentPage('force-password');
                }
            })
            .catch(() => {
                if (cancelled) return;
                tokenStorage.clear();
                tabSession.remove('studentUser');
                tabSession.remove('studentId');
                tabSession.remove('studentEmail');
                setStudentUser(null);
                setStudentId(null);
                setStudentEmail(null);
                if (!isPublicStandalone) {
                    setCurrentPageState('home');
                }
            });

        return () => {
            cancelled = true;
        };
        // Chỉ chạy 1 lần khi mount
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        if (
            studentUser?.mustChangePassword &&
            currentPage !== 'force-password' &&
            !PUBLIC_STANDALONE_PAGES.has(currentPage)
        ) {
            setCurrentPageState('force-password');
        }
    }, [studentUser, currentPage]);

    // Handle authentication redirect guard checks
    const hasAuthSession = Boolean(
        studentId && (tokenStorage.getAccessToken() || tokenStorage.getRefreshToken()),
    );

    useEffect(() => {
        const securePages = ['search', 'detail', 'submission', 'profile'];
        if (securePages.includes(currentPage) && !hasAuthSession) {
            showAlert(
                'Yêu cầu đăng nhập',
                'Vui lòng đăng nhập bằng tài khoản Email sinh viên (@student.ctuet.edu.vn) để sử dụng chức năng này.',
                'warning',
                () => {
                    setCurrentPage('login');
                },
            );
        }
    }, [currentPage, hasAuthSession, showAlert, setCurrentPage]);

    const handleLoginSuccess = (authData) => {
        const { user, accessToken, refreshToken } = authData;
        tokenStorage.setTokens(accessToken, refreshToken);
        setStudentUser(user);
        setStudentId(user.studentId || user.email);
        setStudentEmail(user.email);
        tabSession.set('studentUser', JSON.stringify(user));
        tabSession.set('studentId', user.studentId || user.email);
        tabSession.set('studentEmail', user.email);
        setCurrentPage(user.mustChangePassword ? 'force-password' : 'home');
    };

    const handlePasswordChanged = (user) => {
        const next = { ...(studentUser || {}), ...(user || {}), mustChangePassword: false };
        setStudentUser(next);
        tabSession.set('studentUser', JSON.stringify(next));
        setCurrentPage('home');
    };

    const handleLogout = async () => {
        await authApi.logout();
        tokenStorage.clear();
        tabSession.remove('studentUser');
        setStudentId(null);
        setStudentEmail(null);
        setStudentUser(null);
        setSelectedRecordId(null);
        setSelectedSubmissionId(null);
        tabSession.remove('studentId');
        tabSession.remove('studentEmail');
        setCurrentPage('home');
    };

    const handleAvatarUpdated = (avatarUrl) => {
        setStudentUser((prev) => {
            if (!prev) return prev;
            const next = { ...prev, avatar: avatarUrl || '' };
            tabSession.set('studentUser', JSON.stringify(next));
            return next;
        });
    };

    const handleUserUpdated = (partial) => {
        setStudentUser((prev) => {
            if (!prev) return prev;
            const next = { ...prev, ...(partial || {}) };
            tabSession.set('studentUser', JSON.stringify(next));
            return next;
        });
    };

    // Bỏ hoàn toàn sidebar trái vì toàn bộ điều hướng đã nằm trên Header & menu Tài khoản
    useEffect(() => {
        document.body.classList.remove('has-sidebar');
    }, []);

    // Render Page Views
    const renderPage = () => {
        switch (currentPage) {
            case 'home':
                return (
                    <Home 
                        studentId={studentId} 
                        setCurrentPage={setCurrentPage} 
                        setSelectedRecordId={setSelectedRecordId} 
                        showAlert={showAlert}
                        showConfirm={showConfirm}
                    />
                );
            case 'login':
                return (
                    <Login 
                        onLoginSuccess={handleLoginSuccess} 
                        studentUser={studentUser}
                        setCurrentPage={setCurrentPage} 
                        showAlert={showAlert}
                        showConfirm={showConfirm}
                    />
                );
            case 'force-password':
                return (
                    <ForceChangePassword
                        onChanged={handlePasswordChanged}
                        onLogout={handleLogout}
                    />
                );
            case 'search':
                if (!hasAuthSession) return null;
                return (
                    <Search
                        setCurrentPage={setCurrentPage}
                        setSelectedRecordId={setSelectedRecordId}
                        setSelectedSubmissionId={setSelectedSubmissionId}
                        showAlert={showAlert}
                        showConfirm={showConfirm}
                    />
                );
            case 'submission':
                if (!hasAuthSession) return null;
                return (
                    <SubmissionProgress
                        submissionId={selectedSubmissionId}
                        setCurrentPage={setCurrentPage}
                        setSelectedRecordId={setSelectedRecordId}
                        showAlert={showAlert}
                    />
                );
            case 'detail':
                if (!hasAuthSession) return null;
                return (
                    <Detail
                        recordId={selectedRecordId}
                        studentId={studentId}
                        studentEmail={studentEmail}
                        setCurrentPage={setCurrentPage}
                        showAlert={showAlert}
                        showConfirm={showConfirm}
                    />
                );
            case 'profile':
                if (!hasAuthSession) return null;
                return (
                    <Profile
                        studentUser={studentUser}
                        setCurrentPage={setCurrentPage}
                        showAlert={showAlert}
                        showConfirm={showConfirm}
                        onAvatarUpdated={handleAvatarUpdated}
                        onUserUpdated={handleUserUpdated}
                    />
                );
            case 'procedures':
                return (
                    <Procedures 
                        setCurrentPage={setCurrentPage}
                    />
                );
            case 'guide':
                return (
                    <Guide 
                        setCurrentPage={setCurrentPage}
                    />
                );
            case 'faq':
                return (
                    <Faq 
                        setCurrentPage={setCurrentPage}
                    />
                );
            case 'report':
                return (
                    <BugReport 
                        studentUser={studentUser}
                        setCurrentPage={setCurrentPage}
                        showAlert={showAlert}
                    />
                );
            case 'privacy':
                return (
                    <Privacy 
                        setCurrentPage={setCurrentPage}
                    />
                );
            case 'terms':
                return (
                    <Terms 
                        setCurrentPage={setCurrentPage}
                    />
                );
            case 'verify':
                return (
                    <VerifyDocument
                        token={verifyToken}
                        onGoHome={() => {
                            setVerifyToken(null);
                            setCurrentPage('home');
                        }}
                    />
                );
            default:
                return (
                    <Home 
                        studentId={studentId} 
                        setCurrentPage={setCurrentPage} 
                        setSelectedRecordId={setSelectedRecordId} 
                        showAlert={showAlert}
                        showConfirm={showConfirm}
                    />
                );
        }
    };

    return (
        <div className="app-layout">
            {/* Render header on all views except login */}
            {currentPage !== 'login' && currentPage !== 'force-password' && (
                <Header
                    studentId={studentId}
                    studentUser={studentUser}
                    onLogout={handleLogout}
                    currentPage={currentPage}
                    setCurrentPage={setCurrentPage}
                    setSelectedSubmissionId={setSelectedSubmissionId}
                    showConfirm={showConfirm}
                />
            )}

            {serverWarming && (
                <div
                    role="status"
                    style={{
                        position: 'fixed',
                        top: currentPage === 'login' || currentPage === 'force-password' ? 0 : 80,
                        left: 0,
                        right: 0,
                        zIndex: 998,
                        background: '#fff7ed',
                        color: '#9a3412',
                        borderBottom: '1px solid #fdba74',
                        padding: '10px 16px',
                        textAlign: 'center',
                        fontSize: 14,
                        fontWeight: 600,
                    }}
                >
                    Hệ thống đang kết nối tới máy chủ. Vui lòng đợi trong giây lát...
                </div>
            )}

            {/* Active Content view */}
            {renderPage()}

            {/* Render footer on all views except login */}
            {currentPage !== 'login' && currentPage !== 'force-password' && (
                <Footer 
                    setCurrentPage={setCurrentPage} 
                    isLoggedIn={Boolean(studentId && (tokenStorage.getAccessToken() || tokenStorage.getRefreshToken()))}
                    showConfirm={showConfirm}
                />
            )}

            {/* Custom Modal Container */}
            <CustomModal 
                isOpen={modalConfig.isOpen}
                type={modalConfig.type}
                title={modalConfig.title}
                message={modalConfig.message}
                confirmText={modalConfig.confirmText}
                cancelText={modalConfig.cancelText}
                onConfirm={modalConfig.onConfirm}
                onCancel={modalConfig.onCancel}
            />
            {/* Scroll to Top Button */}
            <button 
                onClick={scrollToTop} 
                className={`scroll-to-top-btn ${showScrollTop ? 'visible' : ''}`}
                aria-label="Cuộn lên đầu trang"
                title="Cuộn lên đầu trang"
            >
                <i className="fa-solid fa-arrow-up"></i>
            </button>

            {currentPage !== 'login' && currentPage !== 'force-password' && (
                <ChatbotWidget
                    key={hasAuthSession ? `auth:${studentId}` : 'guest'}
                    setCurrentPage={setCurrentPage}
                    setSelectedRecordId={setSelectedRecordId}
                    setSelectedSubmissionId={setSelectedSubmissionId}
                    isLoggedIn={hasAuthSession}
                />
            )}
        </div>
    );
}
