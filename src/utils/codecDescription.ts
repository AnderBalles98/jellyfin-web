import type { MediaStream } from '@jellyfin/sdk/lib/generated-client';

/**
 * Human-readable names for codecs Jellyfin reports in MediaStream.Codec.
 * Unknown codecs are rendered as their uppercase slug.
 */
const codecNames = {
    hevc: 'HEVC',
    h265: 'HEVC',
    h264: 'H.264',
    avc: 'H.264',
    ac3: 'AC-3',
    eac3: 'E-AC-3',
    aac: 'AAC',
    av1: 'AV1',
    flac: 'FLAC',
    truehd: 'TrueHD',
    dts: 'DTS',
    mp3: 'MP3'
} as const;

function getReadableCodecName(codec: string | null | undefined): string | null {
    if (typeof codec !== 'string' || !codec) {
        return null;
    }

    const slug = codec.toLowerCase();
    return (codecNames[slug as keyof typeof codecNames] as string | undefined) ?? slug.toUpperCase();
}

/**
 * Builds a readable list of the codecs used by the media that failed to play,
 * e.g. "HEVC / AC-3", so the playback error dialog can name the concrete codecs
 * instead of showing a generic message. Returns '' when there is nothing to
 * describe, so callers can fall back to the generic string.
 *
 * @param mediaStreams the MediaSource.MediaStreams passed through from the player
 * @param audioStreamIndex the Index of the selected audio stream; when not given
 * (null/undefined) the first audio stream is described. Falls back to the first
 * audio stream when the index does not match any Audio stream.
 */
export function getUnsupportedCodecDescription(
    mediaStreams: MediaStream[] | null | undefined,
    audioStreamIndex?: number | null
): string {
    if (!Array.isArray(mediaStreams)) {
        return '';
    }

    try {
        const codecs: string[] = [];
        const seenCodecs = new Set<string>();

        const addCodec = (codec: string | null | undefined) => {
            const name = getReadableCodecName(codec);
            if (name && !seenCodecs.has(name)) {
                seenCodecs.add(name);
                codecs.push(name);
            }
        };

        for (const stream of mediaStreams) {
            if (stream?.Type === 'Video') {
                addCodec(stream.Codec);
            }
        }

        const audioStreams = mediaStreams.filter(stream => stream?.Type === 'Audio');
        const selectedAudioStream = audioStreamIndex != null ?
            audioStreams.find(stream => stream.Index === audioStreamIndex) :
            undefined;
        const audioStreamToDescribe = selectedAudioStream || audioStreams[0];
        addCodec(audioStreamToDescribe?.Codec);

        return codecs.join(' / ');
    } catch {
        // Never throw from the error path: fall back to the generic message.
        return '';
    }
}

/**
 * Translates a playback error code, naming the concrete codecs when they are
 * available. Falls back to translating the raw errorCode (previous behavior)
 * when no codec can be described.
 */
export function buildPlaybackErrorText(
    errorCode: string,
    mediaStreams: MediaStream[] | null | undefined,
    audioStreamIndex: number | null | undefined,
    translate: (key: string, ...args: string[]) => string
): string {
    const description = getUnsupportedCodecDescription(mediaStreams, audioStreamIndex);

    if (description) {
        return translate('PlaybackError.MEDIA_NOT_SUPPORTED_WITH_CODECS', description);
    }

    return translate(errorCode);
}
