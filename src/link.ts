/** 文章の中から最初の http(s) のURLを取り出す。なければ null */
export function findUrl(text: string): string | null {
  // SNSの「コピー」には、URLの前後に文章が付くことがある
  const found = text.match(/https?:\/\/[^\s<>"'「」『』（）、。]+/i);
  if (!found) return null;
  try {
    const url = new URL(found[0]);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

export const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
};
