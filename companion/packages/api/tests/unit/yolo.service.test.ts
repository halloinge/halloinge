import axios from 'axios';
import { afterEach, expect, it, vi } from 'vitest';
import { analyseVideoYolo } from '../../src/ai/yolo/yolo.service.js';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it.each([
  ['http://yolo:8000/', 'http://yolo:8000/yolo/detect'],
  [undefined, 'http://localhost:8000/yolo/detect'],
])('uses the configured pose detection endpoint for YOLO_URL=%s', async (url, endpoint) => {
  vi.stubEnv('YOLO_URL', url);
  const post = vi.spyOn(axios, 'post').mockResolvedValue({ data: { detections: [] } });
  const result = await analyseVideoYolo({ images: ['data:image/jpeg;base64,AA=='] });
  expect(post).toHaveBeenCalledWith(endpoint, expect.anything(), expect.anything());
  expect(result.analysis).toEqual([{ imageIndex: 0, detections: [] }]);
});
