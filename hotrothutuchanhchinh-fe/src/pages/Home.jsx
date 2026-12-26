import React from 'react';
import { useCallback, useEffect, useMemo, useState } from "react";
import { profileApi } from '../services/profileApi';
import { API_BASE_URL } from '../services/http';
import { evaluateNvqsEligibility, resolveNvqsEligibilityKind } from '../constants/nvqsBangMa';
import { evaluateStemMajorEligibility, resolveStemLoanKind } from '../constants/stemLoan';
import { useBranding } from '../constants/branding';
import { useLiveRefresh } from '../hooks/useLiveRefresh';

export default function Home({ studentId, setCurrentPage, setSelectedRecordId, showAlert, showConfirm }) {
    const branding = useBranding();
    //Lấy các đơn từ API
    const [loaiDonList, setLoaiDonList] = useState([]);
    const [studentProfile, setStudentProfile] = useState(null);
    const [procedurePage, setProcedurePage] = useState(1);
    const proceduresPerPage = 10;

    const loadForms = useCallback(() => {
        return fetch(`${API_BASE_URL}/import-forms?limit=100`)
            .then(res => res.json())
            .then(data => {
                setLoaiDonList(data.data || []);
            })
            .catch(err => console.error(err));
    }, []);

    useEffect(() => {
        void loadForms();
    }, [loadForms]);

    useLiveRefresh(loadForms);

    useEffect(() => {
        if (!studentId) {
            setStudentProfile(null);
            return;
        }
        let cancelled = false;
        profileApi.getMyProfile()
            .then((profile) => {
                if (!cancelled) setStudentProfile(profile);
            })
            .catch(() => {
                if (!cancelled) setStudentProfile(null);
            });
        return () => {
            cancelled = true;
        };
    }, [studentId]);

    const visibleLoaiDonList = useMemo(() => {
        if (!studentId || !studentProfile) return loaiDonList;
        return loaiDonList.filter((item) => {
            if (!resolveNvqsEligibilityKind(item)) return true;
            return evaluateNvqsEligibility(item, studentProfile).allowed;
        });
    }, [loaiDonList, studentId, studentProfile]);

    const totalProcedurePages = Math.max(1, Math.ceil(visibleLoaiDonList.length / proceduresPerPage));
    const paginatedLoaiDonList = visibleLoaiDonList.slice(
        (procedurePage - 1) * proceduresPerPage,
        procedurePage * proceduresPerPage
    );

    useEffect(() => {
        if (procedurePage > totalProcedurePages) {
            setProcedurePage(totalProcedurePages);
        }
    }, [procedurePage, totalProcedurePages]);

    const handleProcedureClick = async (loaiDon) => {
        if (loaiDon?.isActive === false) {
            showAlert?.(
                'Biểu mẫu đang khóa',
                'Biểu mẫu này đang tạm ngưng hoạt động. Sinh viên chưa thể xem chi tiết hoặc nộp hồ sơ.',
                'warning',
            );
            return;
        }

        if (!studentId) {
            showConfirm(
                "Yêu cầu đăng nhập",
                `Bạn đang muốn nộp hồ sơ cho thủ tục "${loaiDon.tenDon}". Vui lòng đăng nhập bằng tài khoản Email sinh viên để tiếp tục.`,
                () => {
                    setCurrentPage("login");
                },
                null,
                "warning",
                "Đăng nhập",
                "Hủy bỏ"
            );
            return;
        }

        const needsEligibilityCheck =
            Boolean(resolveNvqsEligibilityKind(loaiDon)) || Boolean(resolveStemLoanKind(loaiDon));
        let activeProfile = studentProfile;
        if (needsEligibilityCheck && !activeProfile) {
            try {
                activeProfile = await profileApi.getMyProfile();
                setStudentProfile(activeProfile);
            } catch {
                activeProfile = null;
            }
        }

        if (resolveNvqsEligibilityKind(loaiDon)) {
            const check = evaluateNvqsEligibility(loaiDon, activeProfile);
            if (!check.allowed) {
                showAlert?.(
                    'Không đủ điều kiện',
                    check.message || 'Bạn không đủ điều kiện sử dụng biểu mẫu này.',
                    'warning',
                );
                return;
            }
        }

        if (resolveStemLoanKind(loaiDon)) {
            const stemCheck = evaluateStemMajorEligibility(loaiDon, activeProfile);
            if (!stemCheck.allowed) {
                showAlert?.(
                    'Không thuộc đối tượng vay vốn STEM',
                    stemCheck.message || 'Bạn chưa đủ điều kiện nộp biểu mẫu vay vốn STEM này.',
                    'warning',
                );
                return;
            }
        }

        setSelectedRecordId(loaiDon._id);
        setCurrentPage("detail");
    };

    const handleScrollToProcedures = (e) => {
        e.preventDefault();
        const element = document.getElementById('procedures');
        if (element) {
            element.scrollIntoView({ behavior: 'smooth' });
        }
    };

    const handleViewGuideClick = (e) => {
        e.preventDefault();
        setCurrentPage('guide');
    };

    return (
        <div>
            {/* Hero Section */}
            <section className="hero-section" id="hero">
                <div className="hero-container" id="container_6_252">
                    {/* Left Hero Content */}
                    <div className="hero-content" id="content_6_253">
                        <div className="badge" id="badge_6_254">
                            <span className="badge-text" id="text_6_255">Hệ thống dịch vụ sinh viên</span>
                        </div>
                        <h2 className="hero-title" id="title_6_257">
                            Hệ thống thủ tục hành chính<br />điện tử dành cho Sinh viên
                        </h2>
                        <p className="hero-desc" id="desc_6_259">
                            Giải quyết các thủ tục hành chính sinh viên trực tuyến nhanh chóng, minh bạch và an toàn. Tích hợp giải pháp chữ ký số bảo mật cho quy trình phê duyệt của {branding.unitFull} và Nhà trường.
                        </p>
                        <div className="hero-actions" id="actions_6_260">
                            <a href="#procedures" className="btn btn-primary" id="btn_6_261" onClick={handleScrollToProcedures}>Nộp hồ sơ ngay</a>
                            <a href="#steps" className="btn btn-secondary" id="btn_6_265" onClick={handleViewGuideClick}>Xem hướng dẫn</a>
                        </div>
                    </div>

                    {/* Right Hero Image */}
                    <div className="hero-image-wrapper" id="image_6_267">
                        <div className="image-card" id="card_6_268">
                            <img
                                src={`${import.meta.env.BASE_URL}assets/images/banner.png`}
                                alt="Tòa nhà Trường Đại học Kỹ thuật - Công nghệ Cần Thơ"
                                className="hero-img"
                                id="img_6_269"
                            />
                        </div>
                    </div>
                </div>
            </section>

            {/* Administrative Procedures Section */}
            <section className="procedures-section" id="procedures">
                <div className="procedures-container" id="container_211_3">
                    {/* Section Header */}
                    <div className="section-header" id="header_211_4">
                        <h2 className="section-title" id="title_211_5">Các thủ tục hành chính</h2>
                        <p className="section-desc" id="desc_211_7">
                            Danh sách các dịch vụ hành chính trực tuyến dành cho sinh viên {branding.university} được giải quyết qua Cổng dịch vụ sinh viên.
                        </p>
                        <div className="underline-decor" id="decor_211_9"></div>
                    </div>

                    {/* Cards Grid */}
                    <div className="cards-grid" id="grid_211_10">
                        {paginatedLoaiDonList.map((loaiDon) => {
                            const locked = loaiDon?.isActive === false;
                            return (
                            <div
                                className={`card${locked ? ' card-locked' : ''}`}
                                key={loaiDon._id}
                                onClick={() => handleProcedureClick(loaiDon)}
                                aria-disabled={locked || undefined}
                            >
                                <div className="card-icon-wrapper">
                                    <i className={`fa-solid ${locked ? 'fa-lock' : 'fa-file-lines'} card-icon`}></i>
                                </div>

                                <h3 className="card-title">
                                    {loaiDon.tenDon}
                                </h3>

                                {locked && (
                                    <p className="card-desc">
                                        Biểu mẫu đang khóa.
                                    </p>
                                )}

                                <div className="card-action">
                                    <a
                                        href="#apply"
                                        className="card-link"
                                        onClick={(e) => {
                                            e.preventDefault();
                                            e.stopPropagation();
                                            handleProcedureClick(loaiDon);
                                        }}
                                    >
                                        {locked ? 'ĐÃ KHÓA' : 'CHI TIẾT'}{" "}
                                        <i className={`fa-solid ${locked ? 'fa-lock' : 'fa-chevron-right'} arrow-icon`}></i>
                                    </a>
                                </div>
                            </div>
                            );
                        })}
                    </div>

                    {totalProcedurePages > 1 && (
                        <div className="pagination-footer-row">
                            <span className="pagination-text">Trang</span>
                            <div className="pagination-pages">
                                {[...Array(totalProcedurePages)].map((_, index) => (
                                    <button
                                        type="button"
                                        key={index + 1}
                                        className={`page-num ${procedurePage === index + 1 ? 'active' : ''}`}
                                        onClick={() => setProcedurePage(index + 1)}
                                        aria-label={`Trang ${index + 1}`}
                                    >
                                        {index + 1}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Grid Subtitle Footer */}
                    <div className="grid-sub-footer" id="sub_footer_211_101">
                        <span className="sub-footer-text" id="text_211_103">Hệ thống hỗ trợ sinh viên — {branding.unitFull}</span>
                    </div>
                </div>
            </section>

            {/* Steps Section */}
            <section className="steps-section" id="steps">
                <div className="steps-container" id="container_6_304">
                    <div className="section-header" id="header_6_305">
                        <h2 className="section-title" id="title_6_307">Quy trình thực hiện</h2>
                        <div className="underline-decor" id="decor_6_308"></div>
                    </div>

                    {/* Steps Progress Layout */}
                    <div className="steps-flow" id="flow_6_309">
                        {/* Step 1 */}
                        <div className="step-card" id="step_6_310">
                            <div className="step-num-badge" id="badge_6_312">
                                <span className="step-num" id="num_6_314">01</span>
                            </div>
                            <h3 className="step-title" id="title_6_316">Sinh viên nộp hồ sơ &amp; xác nhận</h3>
                            <p className="step-desc" id="desc_6_318">Khai báo thông tin, đính kèm minh chứng (nếu có), xem trước PDF và ký xác nhận nộp trực tuyến.</p>
                        </div>

                        <div className="step-arrow"><i className="fa-solid fa-arrow-right-long"></i></div>

                        {/* Step 2 */}
                        <div className="step-card" id="step_6_320">
                            <div className="step-num-badge" id="badge_6_323">
                                <span className="step-num" id="num_6_325">02</span>
                            </div>
                            <h3 className="step-title" id="title_6_327">Chuyên viên phòng kiểm tra</h3>
                            <p className="step-desc" id="desc_6_329">Chuyên viên Phòng CTCT - QLSV - KN đối chiếu dữ liệu, minh chứng và trình duyệt hồ sơ.</p>
                        </div>

                        <div className="step-arrow"><i className="fa-solid fa-arrow-right-long"></i></div>

                        {/* Step 3 */}
                        <div className="step-card" id="step_6_331">
                            <div className="step-num-badge" id="badge_6_334">
                                <span className="step-num" id="num_6_336">03</span>
                            </div>
                            <h3 className="step-title" id="title_6_338">Trưởng phòng &amp; BGH ký số</h3>
                            <p className="step-desc" id="desc_6_340">Trưởng phòng ký nháy và Ban Giám hiệu ký số chính thức bằng VNPT SmartCA (PAdES).</p>
                        </div>

                        <div className="step-arrow"><i className="fa-solid fa-arrow-right-long"></i></div>

                        {/* Step 4 */}
                        <div className="step-card active" id="step_6_342">
                            <div className="step-num-badge" id="badge_6_345">
                                <span className="step-num" id="num_6_346">04</span>
                            </div>
                            <h3 className="step-title" id="title_6_348">Cấp số, QR &amp; nhận kết quả</h3>
                            <p className="step-desc" id="desc_6_350">Hệ thống tự động cấp số văn bản, gắn mã QR xác thực và gửi bản PDF ký số cho sinh viên.</p>
                        </div>
                    </div>
                </div>
            </section>
        </div>
    );
}
