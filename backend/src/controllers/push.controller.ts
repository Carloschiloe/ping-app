import { Request, Response } from 'express';
import { supabaseAdmin } from '../lib/supabaseAdmin';
import { Expo } from 'expo-server-sdk';
import { getFocus, setFocus } from '../services/focusMode.service';

export const saveToken = async (req: Request, res: Response): Promise<void> => {
    try {
        if (!req.user || !req.user.id) {
            res.status(401).json({ error: 'Unauthorized' });
            return;
        }

        const { token } = req.body;
        if (!token) {
            res.status(400).json({ error: 'Token is required' });
            return;
        }

        if (!Expo.isExpoPushToken(token)) {
            res.status(400).json({ error: 'Invalid Expo push token' });
            return;
        }

        // The same phone, now with another account: the previous person's
        // notices must stop arriving here.
        const { error: otherError } = await supabaseAdmin
            .from('profiles')
            .update({ expo_push_token: null })
            .eq('expo_push_token', token)
            .neq('id', req.user.id);
        if (otherError) throw otherError;

        const { error } = await supabaseAdmin
            .from('profiles')
            .update({ expo_push_token: token })
            .eq('id', req.user.id);

        if (error) throw error;

        res.json({ success: true });
    } catch (err: any) {
        res.status(500).json({ error: 'Unable to save push token' });
    }
};

/** Signing out on this phone: it stops receiving my notices. Another phone of mine keeps its own. */
export const forgetToken = async (req: Request, res: Response): Promise<void> => {
    try {
        const { error } = await supabaseAdmin
            .from('profiles')
            .update({ expo_push_token: null })
            .eq('id', req.user!.id)
            .eq('expo_push_token', req.body.token);
        if (error) throw error;
        res.json({ success: true });
    } catch {
        res.status(500).json({ error: 'Unable to forget push token' });
    }
};

export const getFocusMode = async (req: Request, res: Response): Promise<void> => {
    try {
        res.json({ until: await getFocus(req.user!.id) });
    } catch {
        res.status(500).json({ error: 'Unable to read focus mode' });
    }
};

export const setFocusMode = async (req: Request, res: Response): Promise<void> => {
    try {
        res.json({ until: await setFocus(req.user!.id, req.body.minutes) });
    } catch {
        res.status(500).json({ error: 'Unable to save focus mode' });
    }
};
