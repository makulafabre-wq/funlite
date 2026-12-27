import { UPLOAD_TICKET_URL } from './uploadConfig';

/** Old videos live on Bunny; new ones live on ImageKit and their id starts with "ik-". */
const BUNNY = 'https://vz-e91c29a7-705.b-cdn.net';
export const IMAGEKIT = (process.env.EXPO_PUBLIC_IMAGEKIT_URL_ENDPOINT || 'https://ik.imagekit.io/vex71fnvj').replace(/\/+$/, '');
export const IMAGEKIT_FOLDER = '/funtok/videos';
const PREFIX = 'ik-';

export const isImageKit = (id: string) => !!id && id.startsWith(PREFIX);
export const newImageKitId = (name: string) => `${PREFIX}${name}`;
const path = (id: string) => `${IMAGEKIT_FOLDER}/${id.slice(PREFIX.length)}.mp4`;

/** Address the player streams from. */
export function playUrl(id: string) {
  return isImageKit(id) ? `${IMAGEKIT}${path(id)}` : `${BUNNY}/${id}/playlist.m3u8`;
}

/** Cover picture shown while the video loads. */
export function coverUrl(id: string, width?: number) {
  if (isImageKit(id)) return `${IMAGEKIT}${path(id)}/ik-thumbnail.jpg${width ? `?tr=w-${width}` : ''}`;
  return `${BUNNY}/${id}/thumbnail.jpg${width ? `?width=${width}` : ''}`;
}

/** Secure service that hands out short-lived ImageKit upload permission. */
export const uploadTicketUrl = () => process.env.EXPO_PUBLIC_UPLOAD_TICKET_URL || UPLOAD_TICKET_URL;
