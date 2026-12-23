/**
 * Phiên đăng nhập theo từng tab.
 * localStorage dùng chung mọi tab nên hai tài khoản sẽ đè lên nhau.
 */
export const tabSession = {
  get(key) {
    const own = sessionStorage.getItem(key);
    if (own != null) return own;

    const shared = localStorage.getItem(key);
    if (shared == null) return null;

    sessionStorage.setItem(key, shared);
    localStorage.removeItem(key);
    return shared;
  },

  set(key, value) {
    sessionStorage.setItem(key, value);
    localStorage.removeItem(key);
  },

  remove(key) {
    sessionStorage.removeItem(key);
    localStorage.removeItem(key);
  },
};
