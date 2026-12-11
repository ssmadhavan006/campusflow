import { api } from '../services/api';

export async function downloadProtectedFile(
  url: string,
  filename: string,
  mimeType?: string
): Promise<void> {
  const res = await api.get(url, { responseType: 'blob' });
  const blob = mimeType ? new Blob([res.data], { type: mimeType }) : new Blob([res.data]);
  const objectUrl = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
    window.URL.revokeObjectURL(objectUrl);
  }
}
