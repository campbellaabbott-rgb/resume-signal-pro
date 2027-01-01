/** Types for scripts/job-board-upload-size.mjs (job-board .135): the upload measured raw and escaped. */
export interface UploadTally { raw: number; escaped: number }
export declare const ROOT: string;
export declare const DIRS: string[];
export declare const ESCAPED_GUARD: number;
export declare const ESCAPED_TRIGGER: number;
export declare const RAW_GUARD: number;
export declare const RAW_TRIGGER: number;
export declare function sizesOf(buf: Buffer): UploadTally;
export declare function tally(buffers: Buffer[]): UploadTally;
export declare function uploadBuffers(ref?: string): Buffer[];
export declare function overTheLines(t: UploadTally, lines?: { ESCAPED_GUARD: number; ESCAPED_TRIGGER: number; RAW_GUARD: number; RAW_TRIGGER: number }): string | null;
