// 그림 파일 저장소: Amazon S3 (배포) / 로컬 폴더 (개발, S3_BUCKET 미설정 시)
// 버킷은 비공개로 두고, 볼 때만 서버가 만든 임시 주소(presigned URL)로 내려줌
const fs = require('fs/promises');
const path = require('path');
const { ROOT, STORAGE } = require('../config');

const useS3 = Boolean(STORAGE.BUCKET);
const LOCAL_DIR = path.join(ROOT, 'data', 'drawings');

let s3, S3;
if (useS3) {
  S3 = require('@aws-sdk/client-s3');
  s3 = new S3.S3Client({ region: STORAGE.REGION });
}
const { getSignedUrl } = useS3 ? require('@aws-sdk/s3-request-presigner') : {};

/** key 는 서버가 만든 값만 사용 (예: drawings/12/1732500000000.jpg) */
const localPath = (key) => {
  const p = path.join(LOCAL_DIR, path.relative('drawings', key));
  if (!p.startsWith(LOCAL_DIR)) throw new Error('잘못된 경로');
  return p;
};

async function put(key, buffer, contentType = 'image/jpeg') {
  if (useS3) {
    await s3.send(new S3.PutObjectCommand({ Bucket: STORAGE.BUCKET, Key: key, Body: buffer, ContentType: contentType }));
    return;
  }
  const file = localPath(key);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, buffer);
}

/** 보기용 주소: S3 는 임시 서명 주소, 로컬은 data URL */
async function viewUrl(key) {
  if (useS3) {
    return getSignedUrl(s3, new S3.GetObjectCommand({ Bucket: STORAGE.BUCKET, Key: key }), { expiresIn: STORAGE.URL_TTL });
  }
  const buf = await fs.readFile(localPath(key)).catch(() => null);
  const type = key.endsWith('.png') ? 'image/png' : 'image/jpeg';
  return buf ? `data:${type};base64,${buf.toString('base64')}` : null;
}

async function remove(key) {
  if (useS3) {
    await s3.send(new S3.DeleteObjectCommand({ Bucket: STORAGE.BUCKET, Key: key }));
    return;
  }
  await fs.unlink(localPath(key)).catch(() => {});
}

const describe = () => (useS3 ? `S3 s3://${STORAGE.BUCKET} (${STORAGE.REGION})` : `로컬 폴더 ${LOCAL_DIR}`);

module.exports = { put, viewUrl, remove, describe, useS3 };
