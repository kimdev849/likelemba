/** Configuration mobile. Aucun secret n'est stocké dans l'application. */
const PRODUCTION_API_URL = 'https://likelemba-api-fv5c.onrender.com/api/v1';

/** Backend URL. Falls back to the production backend, never to localhost. */
export const API_URL = (process.env.EXPO_PUBLIC_API_URL || PRODUCTION_API_URL).replace(/\/+$/, '');
export const APP_NAME = 'LIKELEMBA+';
export const DEFAULT_COUNTRY_CODE = 'CG';
export const DEFAULT_DIAL_CODE = '+242';
