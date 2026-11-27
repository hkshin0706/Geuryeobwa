// REST API 호출 (로그인 토큰 자동 첨부)
import { storage } from './storage.js';

export async function api(path, body) {
  const token = storage.get('token');
  const res = await fetch(path, {
    method: body ? 'POST' : 'GET',
    // X-Session-Token: CloudFront 를 거쳐도 확실히 전달되는 커스텀 헤더 (Authorization 은 예비)
    headers: { 'Content-Type': 'application/json', ...(token ? { 'X-Session-Token': token, Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || '요청 실패'), { status: res.status });
  return data;
}
