// Where uploaded files live: a folder on disk, or Netlify Blobs when deployed on Netlify.
//   put(key, buffer)  get(key) → Buffer | null  remove(key)
import fs from 'node:fs/promises';
import path from 'node:path';

export async function diskStorage(dir) {
  await fs.mkdir(dir, { recursive: true });
  const at = (key) => path.join(dir, path.basename(key));
  return {
    put: (key, buf) => fs.writeFile(at(key), buf),
    get: (key) => fs.readFile(at(key)).catch((e) => (e.code === 'ENOENT' ? null : Promise.reject(e))),
    remove: (key) => fs.rm(at(key), { force: true }),
  };
}

export async function blobStorage(name = 'uploads') {
  const { getStore } = await import('@netlify/blobs');
  const store = getStore({ name, consistency: 'strong' });
  return {
    put: (key, buf) => store.set(key, new Uint8Array(buf).buffer),
    get: async (key) => {
      const data = await store.get(key, { type: 'arrayBuffer' });
      return data === null ? null : Buffer.from(data);
    },
    remove: (key) => store.delete(key),
  };
}
