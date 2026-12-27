import mongoose from 'mongoose';

const BUCKET_NAME = 'appPhotoMedia';

function bucket(): mongoose.mongo.GridFSBucket {
  const database = mongoose.connection.db;
  if (!database) throw new Error('MongoDB is not connected');
  return new mongoose.mongo.GridFSBucket(database, { bucketName: BUCKET_NAME });
}

export async function storePhotoMedia({
  id,
  data,
  filename,
  contentType,
  patient,
  organization,
}: {
  id: mongoose.Types.ObjectId;
  data: Buffer;
  filename: string;
  contentType: string;
  patient: string;
  organization: string;
}): Promise<void> {
  const upload = bucket().openUploadStreamWithId(id, filename || String(id), {
    contentType,
    metadata: { patient, organization, contentType },
  });
  await new Promise<void>((resolve, reject) => {
    upload.once('error', reject);
    upload.once('finish', () => resolve());
    upload.end(data);
  });
}

export async function readPhotoMedia(id: mongoose.Types.ObjectId): Promise<Buffer> {
  const chunks: Buffer[] = [];
  const download = bucket().openDownloadStream(id);
  return new Promise<Buffer>((resolve, reject) => {
    download.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
    download.once('error', reject);
    download.once('end', () => resolve(Buffer.concat(chunks)));
  });
}

export async function deletePhotoMedia(id: mongoose.Types.ObjectId): Promise<void> {
  try {
    await bucket().delete(id);
  } catch (error: any) {
    if (error?.code !== 'ENOENT' && error?.message !== 'FileNotFound') throw error;
  }
}
