export interface Word { time: number; duration: number; text: string }
export interface LyricToken { text: string; reading: string; pronunciation?: string; roman?: string; base?: string; pos?: string }
export interface LyricLine { id: string; time: number; end: number; text: string; roman?: string; translation?: string; tokens?: LyricToken[]; words?: Word[]; wordTimingSource?: 'generated'|'manual' }
export interface Song { id: string; title: string; artist: string; duration: number; lines: LyricLine[]; neteaseId?: string; audio?: Blob; accompaniment?: Blob; preview?: boolean; audioStart?: number; readingOverrides?: Record<string,string>; englishOverrides?: Record<string,string> }
export interface Take { id: string; songId: string; title: string; created: number; duration: number; blob: Blob; start: number; end: number }
export type DesktopThemeId = (typeof import('./desktop-themes.mjs').desktopThemes)[number]['id'];
export interface Settings { ruby: boolean; englishRuby: boolean; roman: boolean; translation: boolean; autoScroll: boolean; wordSweep: boolean; offset: number; countdown: number; desktopLayout:'single'|'dual'; desktopTranslation:boolean; desktopTheme:DesktopThemeId }

export interface Playlist { id:string; name:string; songIds:string[]; created:number; updated:number; builtin?:boolean }
