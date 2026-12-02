import { describe, expect, it } from "vitest";
import { pairAppleLivePhotoFiles } from "@/components/MemoEditor/edit/hooks/useFileUpload";
import type { LocalFile } from "@/components/MemoEditor/edit/types/attachment";
import { MotionMediaFamily, MotionMediaRole } from "@/types/proto/api/attachment_service_pb";

const localFile = (name: string, type: string, previewUrl: string): LocalFile => ({
  file: new File(["content"], name, { type }),
  content: new Uint8Array([1]),
  previewUrl,
  origin: "upload",
});

describe("Apple Live Photo local file pairing", () => {
  it("pairs image and video files with the same filename stem", () => {
    const [still, video] = pairAppleLivePhotoFiles([
      localFile("IMG_0001.HEIC", "image/heic", "blob:still"),
      localFile("IMG_0001.MOV", "video/quicktime", "blob:video"),
    ]);

    expect(still.motionMedia).toMatchObject({
      family: MotionMediaFamily.APPLE_LIVE_PHOTO,
      role: MotionMediaRole.STILL,
      groupId: expect.stringMatching(/^img_0001-/),
    });
    expect(video.motionMedia).toMatchObject({
      family: MotionMediaFamily.APPLE_LIVE_PHOTO,
      role: MotionMediaRole.VIDEO,
      groupId: still.motionMedia?.groupId,
    });
  });

  it("pairs files case-insensitively without reordering an interleaved upload", () => {
    const [video, unrelated, still] = pairAppleLivePhotoFiles([
      localFile("IMG_0001.MOV", "video/quicktime", "blob:video"),
      localFile("IMG_0002.jpg", "image/jpeg", "blob:unrelated"),
      localFile("img_0001.heic", "image/heic", "blob:still"),
    ]);

    expect([video.previewUrl, unrelated.previewUrl, still.previewUrl]).toEqual(["blob:video", "blob:unrelated", "blob:still"]);
    expect(video.motionMedia?.role).toBe(MotionMediaRole.VIDEO);
    expect(still.motionMedia?.role).toBe(MotionMediaRole.STILL);
    expect(still.motionMedia?.groupId).toBe(video.motionMedia?.groupId);
    expect(unrelated.motionMedia).toBeUndefined();
  });

  it("leaves an ambiguous same-stem group as individual attachments", () => {
    const files = [
      localFile("IMG_0001.HEIC", "image/heic", "blob:still"),
      localFile("IMG_0001.JPG", "image/jpeg", "blob:other-still"),
      localFile("IMG_0001.MOV", "video/quicktime", "blob:video"),
    ];

    expect(pairAppleLivePhotoFiles(files)).toEqual(files);
  });

  it("does not pair unsupported MIME combinations", () => {
    const [first, second] = pairAppleLivePhotoFiles([
      localFile("IMG_0001.HEIC", "image/heic", "blob:still"),
      localFile("IMG_0001.TXT", "text/plain", "blob:text"),
    ]);

    expect(first.motionMedia).toBeUndefined();
    expect(second.motionMedia).toBeUndefined();
  });
});
