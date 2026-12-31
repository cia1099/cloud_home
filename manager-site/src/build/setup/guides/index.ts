import type { Guide } from '../types.ts';
import { APPLE } from './apple.ts';
import { DRIVE } from './drive.ts';
import { ENV_FILES } from './envfiles.ts';
import { FFMPEG } from './ffmpeg.ts';
import { FIREBASE } from './firebase.ts';
import { GOOGLE_PHOTOS } from './google-photos.ts';
import { INSTALL } from './install.ts';
import { LINE } from './line.ts';
import { MAPS } from './maps.ts';
import { PHOTOS } from './photos.ts';
import { TELEGRAM } from './telegram.ts';

/** In the order they are listed on /setup/ and in the wiki: install first, then the integrations people need soonest. */
export const GUIDES: Guide[] = [INSTALL, DRIVE, GOOGLE_PHOTOS, TELEGRAM, LINE, FIREBASE, ENV_FILES, FFMPEG, PHOTOS, MAPS, APPLE];
