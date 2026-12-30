// This module is loaded only for a video upload in an editor with WebCodecs.
import {
  Input,
  BlobSource,
  ALL_FORMATS,
  Output,
  BufferTarget,
  Mp4OutputFormat,
  WebMOutputFormat,
  Conversion,
} from "mediabunny";

export async function encodeMovie(file, update, signal, compatible = false) {
  const input = new Input({
    source: new BlobSource(file),
    formats: ALL_FORMATS,
  });
  let conversion;
  const stop = () => {
    conversion?.cancel().catch(() => {});
  };
  signal.addEventListener("abort", stop, { once: true });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || signal.aborted) return file;
    const [width, height, duration] = await Promise.all([
      track.getDisplayWidth(),
      track.getDisplayHeight(),
      input.computeDuration(),
    ]);
    const webm = file.type === "video/webm" && !compatible;
    const target = Math.floor((37 * 1024 * 1024 * 8) / duration) - 144000;
    const bitrate = Math.max(
      320000,
      Math.min(
        target,
        1700000,
        Math.max(600000, Math.round(width * height * 1.9)),
      ),
    );
    if (
      !(duration > 0) ||
      (!compatible && ((bitrate + 128000) * duration) / 8 > file.size * 0.94)
    )
      return file;
    const output = new Output({
      format: webm ? new WebMOutputFormat() : new Mp4OutputFormat(),
      target: new BufferTarget(),
    });
    const scale = Math.min(
      1,
      (bitrate < 650000 ? 720 : bitrate < 1000000 ? 960 : 1280) /
        Math.max(width, height),
    );
    conversion = await Conversion.init({
      input,
      output,
      showWarnings: false,
      ...(!webm ? {audio:{codec:"aac",bitrate:96000}} : target < 1300000 ? {audio:{bitrate:96000}} : {}),
      video: {
        width: Math.max(2, Math.round((width * scale) / 2) * 2),
        height: Math.max(2, Math.round((height * scale) / 2) * 2),
        fit: "contain",
        codec: webm ? "vp9" : "avc",
        bitrate,
        forceTranscode: true,
      },
    });
    if (
      signal.aborted ||
      !conversion.isValid ||
      conversion.discardedTracks.length
    )
      return file;
    conversion.onProgress = (progress) => update(Math.round(progress * 100));
    await conversion.execute();
    const buffer = output.target.buffer;
    if (signal.aborted || !buffer?.byteLength || (!compatible && buffer.byteLength >= file.size))
      return file;
    const result = new File(
      [buffer],
      file.name.replace(/\.[^.]+$/, webm ? ".webm" : ".mp4"),
      {
        type: webm ? "video/webm" : "video/mp4",
      },
    );
    const check = new Input({
      source: new BlobSource(result),
      formats: ALL_FORMATS,
    });
    try {
      if (
        !(await check.getPrimaryVideoTrack()) ||
        ((await input.getPrimaryAudioTrack()) &&
          !(await check.getPrimaryAudioTrack()))
      )
        return file;
      if (Math.abs((await check.computeDuration()) - duration) > 0.5)
        return file;
      return result;
    } finally {
      check.dispose();
    }
  } finally {
    signal.removeEventListener("abort", stop);
    input.dispose();
  }
}
