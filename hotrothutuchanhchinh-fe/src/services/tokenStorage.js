import { tabSession } from './tabSession';

const ACCESS_TOKEN_KEY = 'student_access_token';
const REFRESH_TOKEN_KEY = 'student_refresh_token';

export const tokenStorage = {
    setTokens(accessToken, refreshToken) {
        tabSession.set(ACCESS_TOKEN_KEY, accessToken);
        tabSession.set(REFRESH_TOKEN_KEY, refreshToken);
    },

    getAccessToken() {
        return tabSession.get(ACCESS_TOKEN_KEY);
    },

    getRefreshToken() {
        return tabSession.get(REFRESH_TOKEN_KEY);
    },

    clear() {
        tabSession.remove(ACCESS_TOKEN_KEY);
        tabSession.remove(REFRESH_TOKEN_KEY);
    }
};
