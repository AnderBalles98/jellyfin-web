import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Events as HlsEvents, ErrorTypes as HlsErrorTypes } from 'hls.js/dist/hls.js';
import { MediaError } from 'types/mediaError';

// htmlMediaHelper keeps the recovery throttling timestamps (recoverDecodingErrorDate /
// recoverSwapAudioCodecDate) in module scope, so each test needs a fresh module instance.
// Events is re-imported together with the helper on purpose: after vi.resetModules() the
// helper closes over a different Events singleton than a statically imported one.
async function loadHlsHelper() {
    vi.resetModules();

    const [eventsModule, helperModule] = await Promise.all([
        import('../utils/events'),
        import('./htmlMediaHelper')
    ]);

    return {
        Events: eventsModule.default,
        bindEventsToHlsPlayer: helperModule.bindEventsToHlsPlayer
    };
}

const noop = () => {
    // intentionally empty
};

// bindEventsToHlsPlayer delivers fatal errors either through the reject callback (when it is
// still provided, i.e. playback has not started) or through onErrorInternal -> Events.trigger.
// The tests below accept either channel so they do not dictate how the fix is wired up.
function createHlsHarness() {
    const handlers = {};
    const hls = {
        destroy: vi.fn(),
        startLoad: vi.fn(),
        on: (eventName, callback) => {
            handlers[eventName] = handlers[eventName] || [];
            handlers[eventName].push(callback);
        }
    };

    const emitHlsError = (data) => {
        (handlers[HlsEvents.ERROR] || []).forEach((callback) => {
            callback(HlsEvents.ERROR, data);
        });
    };

    return { hls, emitHlsError };
}

describe('Components: htmlMediaHelper HLS fatal error handling', () => {
    // The error path logs a lot; keep the test output readable.
    beforeEach(() => {
        vi.spyOn(console, 'error').mockImplementation(noop);
        vi.spyOn(console, 'debug').mockImplementation(noop);
    });

    it('should destroy the player and report MEDIA_NOT_SUPPORTED when the manifest declares unsupported codecs', async () => {
        const { Events, bindEventsToHlsPlayer } = await loadHlsHelper();
        const { hls, emitHlsError } = createHlsHarness();

        const recoverMediaError = vi.fn();
        const swapAudioCodec = vi.fn();
        const instance = { _hlsPlayer: { recoverMediaError, swapAudioCodec } };
        const reportedErrors = [];

        Events.on(instance, 'error', (event, error) => reportedErrors.push(error));

        const reject = vi.fn((error) => {
            if (error) {
                reportedErrors.push(error);
            }
        });

        // bindEventsToHlsPlayer only touches elem from the MANIFEST_PARSED handler, which this
        // test never fires, so a bare object is enough here.
        bindEventsToHlsPlayer(instance, hls, {}, noop, noop, reject);

        emitHlsError({
            type: HlsErrorTypes.MEDIA_ERROR,
            details: 'manifestIncompatibleCodecsError',
            fatal: true
        });

        // Retrying cannot help: the client cannot decode the codecs advertised by the manifest.
        expect(recoverMediaError).not.toHaveBeenCalled();
        expect(swapAudioCodec).not.toHaveBeenCalled();
        expect(hls.destroy).toHaveBeenCalled();
        expect(reject).toHaveBeenCalledWith(MediaError.MEDIA_NOT_SUPPORTED);
        expect(reportedErrors).toContain(MediaError.MEDIA_NOT_SUPPORTED);
    });

    it('should still try to recover from a generic fatal media error', async () => {
        const { Events, bindEventsToHlsPlayer } = await loadHlsHelper();
        const { hls, emitHlsError } = createHlsHarness();

        const recoverMediaError = vi.fn();
        const swapAudioCodec = vi.fn();
        const instance = { _hlsPlayer: { recoverMediaError, swapAudioCodec } };
        const reportedErrors = [];

        Events.on(instance, 'error', (event, error) => {
            reportedErrors.push(error);
        });

        bindEventsToHlsPlayer(instance, hls, {}, noop, noop, noop);

        emitHlsError({
            type: HlsErrorTypes.MEDIA_ERROR,
            details: 'bufferAppendError',
            fatal: true
        });

        expect(recoverMediaError).toHaveBeenCalled();
        expect(hls.destroy).not.toHaveBeenCalled();
        expect(reportedErrors).toHaveLength(0);
    });
});
