import { useRef, useState } from 'react';
import { supabase } from '../lib/supabase';

interface Props {
  userId: string;
  currentUrl?: string | null;
  name?: string;
  size?: number;
  onUploaded: (url: string) => void;
}

function initials(name?: string) {
  if (!name) return '?';
  return name.split(' ').slice(0, 2).map(w => w[0]).join('').toUpperCase();
}

export default function AvatarUpload({ userId, currentUrl, name, size = 88, onUploaded }: Props) {
  const [preview,   setPreview]   = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error,     setError]     = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const displayUrl = preview || currentUrl;

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { setError('Image must be under 5 MB'); return; }
    if (!file.type.startsWith('image/')) { setError('Please choose an image file'); return; }

    setError('');
    setPreview(URL.createObjectURL(file));
    setUploading(true);

    try {
      const { error: upErr } = await supabase.storage
        .from('profile-photos')
        .upload(userId, file, { upsert: true, contentType: file.type });
      if (upErr) throw upErr;

      const { data: { publicUrl } } = supabase.storage
        .from('profile-photos')
        .getPublicUrl(userId);

      const bustedUrl = `${publicUrl}?t=${Date.now()}`;
      onUploaded(bustedUrl);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Upload failed');
      setPreview(null);
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  return (
    <div className="flex flex-col items-center gap-2">
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={uploading}
        className="relative rounded-full overflow-hidden flex-shrink-0 transition-opacity"
        style={{ width: size, height: size, opacity: uploading ? 0.7 : 1 }}
      >
        {displayUrl ? (
          <img src={displayUrl} alt={name} className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full flex items-center justify-center font-bold text-white"
            style={{
              background: 'linear-gradient(135deg,#059669,#047857)',
              fontSize: size * 0.32,
            }}>
            {initials(name)}
          </div>
        )}

        {/* Camera overlay */}
        <div className="absolute inset-0 flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity"
          style={{background:'rgba(0,0,0,0.45)'}}>
          {uploading ? (
            <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
          ) : (
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
              <path d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z"
                stroke="white" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
              <circle cx="12" cy="13" r="4" stroke="white" strokeWidth="1.8"/>
            </svg>
          )}
        </div>

        {/* Edit badge */}
        <span className="absolute bottom-0 right-0 w-6 h-6 rounded-full flex items-center justify-center"
          style={{background:'#34D399', border:'2px solid #0D2C1A'}}>
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none">
            <path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"
              stroke="#0D2C1A" strokeWidth="2.5" strokeLinecap="round"/>
          </svg>
        </span>
      </button>

      {error && <p className="text-red-400 text-[11px]">{error}</p>}

      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={handleFile}
      />
    </div>
  );
}
