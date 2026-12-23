export default function HomeBackButton({
    setCurrentPage,
    targetPage = 'home',
    label = 'Quay lại trang chủ',
}) {
    const handleClick = (event) => {
        event.preventDefault();
        // Ưu tiên trang trước trong lịch sử app; không có thì về trang đích
        if (window.history.state?.app) {
            window.history.back();
            return;
        }
        setCurrentPage(targetPage);
    };

    return (
        <button
            type="button"
            className="home-back-button"
            onClick={handleClick}
            aria-label={label}
        >
            <i className="fa-solid fa-arrow-left" aria-hidden="true"></i>
            <span>{label}</span>
        </button>
    );
}
