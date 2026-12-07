import { describe, expect, it } from 'vitest';
import type { MediaStream } from '@jellyfin/sdk/lib/generated-client';

/**
 * FASE 10 RED tests for naming concrete codecs in the playback error dialog.
 *
 * These tests intentionally import the module that does not exist yet, so the whole
 * suite fails until the implementation lands (FASE 10 GREEN). The proposed location is
 * src/utils/codecDescription.ts with two exports:
 *   - getUnsupportedCodecDescription(mediaStreams, audioStreamIndex): string
 *   - buildPlaybackErrorText(errorCode, mediaStreams, audioStreamIndex, translate)
 */

import { getUnsupportedCodecDescription, buildPlaybackErrorText } from './codecDescription';

// Minimal stand-in for a MediaStream from MediaSource.MediaStreams (playbackmanager.js
// passes streamInfo.mediaSource.MediaStreams straight through). Only Type and Codec are
// needed by the description builder.
interface TestMediaStream {
    Type: string;
    Codec?: string | null;
}

// The generated MediaStreamType is an enum, so plain string literals are not assignable to
// MediaStream. Cast through unknown to keep the literals readable in the tests below.
const asStreams = (streams: TestMediaStream[]) => streams as unknown as MediaStream[];

// Realistic payload for the HEVC failure case: one hevc video track and six ac3 audio tracks.
// Cast to MediaStream: only Type and Codec are meaningful to the description builder, and the
// generated MediaStreamType is an enum that would force every literal below to be cast in place.
const realWorldHevcStreams = asStreams([
    { Type: 'Video', Codec: 'hevc' },
    { Type: 'Audio', Codec: 'ac3' },
    { Type: 'Audio', Codec: 'ac3' },
    { Type: 'Audio', Codec: 'ac3' },
    { Type: 'Audio', Codec: 'ac3' },
    { Type: 'Audio', Codec: 'ac3' },
    { Type: 'Audio', Codec: 'ac3' }
]);

describe('Utils: codecDescription', () => {
    describe('Method: getUnsupportedCodecDescription', () => {
        it('should name both the hevc video codec and the ac3 audio codec (real-world failure case)', () => {
            const description = getUnsupportedCodecDescription(
                [
                    { Type: 'Video', Codec: 'hevc' },
                    { Type: 'Audio', Codec: 'ac3' }
                ],
                0
            );

            expect(description).toContain('HEVC');
            expect(description).toContain('AC-3');
        });

        it('should map h264 to H.264 and aac to AAC', () => {
            const description = getUnsupportedCodecDescription(
                [
                    { Type: 'Video', Codec: 'h264' },
                    { Type: 'Audio', Codec: 'aac' }
                ],
                0
            );

            expect(description).toContain('H.264');
            expect(description).toContain('AAC');
        });

        it('should return only the video codec when there is no audio stream, without a dangling separator', () => {
            const description = getUnsupportedCodecDescription(
                [{ Type: 'Video', Codec: 'hevc' }]
            );

            expect(description).toContain('HEVC');
            expect(description).not.toContain('/');
        });

        it('should return an empty string for empty MediaStreams so the dialog falls back to the generic message', () => {
            expect(getUnsupportedCodecDescription([])).toBe('');
        });

        it('should return an empty string for undefined MediaStreams without throwing', () => {
            let description: string | undefined;
            expect(() => {
                description = getUnsupportedCodecDescription(undefined);
            }).not.toThrow();
            expect(description).toBe('');
        });

        it('should not repeat ac3 six times for the real-world hevc item with six ac3 audio tracks', () => {
            const description = getUnsupportedCodecDescription(realWorldHevcStreams, 0);

            expect(description).toContain('HEVC');
            expect(description.match(/AC-3/g)).toHaveLength(1);
        });

        it('should pass an unknown codec through in uppercase without throwing', () => {
            expect(() => {
                const av1 = getUnsupportedCodecDescription([{ Type: 'Video', Codec: 'av1' }]);
                const foo = getUnsupportedCodecDescription([{ Type: 'Video', Codec: 'foo' }]);

                expect(av1).toContain('AV1');
                expect(foo).toContain('FOO');
            }).not.toThrow();
        });
    });

    describe('Method: buildPlaybackErrorText', () => {
        // Stand-in for globalize.translate: returns the raw string when there is no entry,
        // and interpolates {0} placeholders otherwise.
        const fakeTranslate = (key: string, ...args: string[]): string => {
            if (key === 'PlaybackError.MEDIA_NOT_SUPPORTED_WITH_CODECS') {
                return args.length ?
                    `Playback failed: this device cannot play ${args[0]}. Transcoding is disabled on the server, so the media cannot be converted for it.` :
                    'PlaybackError.MEDIA_NOT_SUPPORTED_WITH_CODECS';
            }
            return key === 'PlaybackError.MEDIA_NOT_SUPPORTED' ?
                'Playback failed because the media is not supported by this client.' :
                key;
        };

        it('should use the new codecs-aware string and interpolate the codec names when they are available', () => {
            const text = buildPlaybackErrorText(
                'PlaybackError.MEDIA_NOT_SUPPORTED',
                realWorldHevcStreams,
                0,
                fakeTranslate
            );

            expect(text).toContain('HEVC');
            expect(text).toContain('AC-3');
            expect(text).toContain('Transcoding is disabled on the server');
            expect(text).not.toBe(fakeTranslate('PlaybackError.MEDIA_NOT_SUPPORTED'));
        });

        it('should fall back to the old generic string when MediaStreams are unavailable', () => {
            const text = buildPlaybackErrorText(
                'PlaybackError.MEDIA_NOT_SUPPORTED',
                undefined,
                undefined,
                fakeTranslate
            );

            expect(text).toBe(fakeTranslate('PlaybackError.MEDIA_NOT_SUPPORTED'));
            expect(text).not.toContain('Transcoding is disabled on the server');
        });
    });
});
