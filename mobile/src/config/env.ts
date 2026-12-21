/** Configuration mobile. Aucun secret n'est stocké dans l'application. */
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000/api/v1').replace(/\/+$/, '');
export const APP_NAME = 'LIKELEMBA+';
export const DEFAULT_COUNTRY_CODE = 'CG';
export const DEFAULT_DIAL_CODE = '+242';
