import { isMessageTombstoned, resolveDeletedMessageLabel, resolveMessageContent } from './messageCompat';

// The line under a chat's name. Old attachments keep their address inside the
// text («[audio]https://…»): the person reads what it is, never the address.
export function messagePreview(message: any): string {
    if (isMessageTombstoned(message)) return resolveDeletedMessageLabel(message);
    const text = resolveMessageContent(message).trim();
    if (/^\[audio\]/i.test(text)) return 'Audio';
    if (/^\[imagen\]/i.test(text)) return 'Imagen';
    if (/^\[video\]/i.test(text)) return 'Video';
    const file = text.match(/^\[document=([^\]]+)\]/i);
    if (file) return file[1];
    return text.replace(/^\[location\]\s*/i, 'Ubicación: ');
}
