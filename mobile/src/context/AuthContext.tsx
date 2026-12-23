import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Session, User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import * as Localization from 'expo-localization';
import * as Linking from 'expo-linking';
import { clearOfflineMessageQueue } from '../utils/offlineQueueStorage';
import { parseAuthRedirectUrl } from '../utils/authRedirect';
import { clearPrivateFileReadCache } from '../lib/privateFiles';
import { getDeviceTimeZone } from '../utils/timeZone';
import { stopBriefingAlarm } from '../utils/briefingAlarm';
import { sayHello } from '../utils/appTelemetry';
import { setDrivingAccount } from '../utils/drivingAccount';

type AuthConfig = {
    session: Session | null;
    user: User | null;
    isCurrentAccount: (id: string) => boolean;
    initialized: boolean;
    profile: AuthProfile | null;
    profileComplete: boolean | null;
    passwordRecoveryPending: boolean;
    clearPasswordRecovery: () => void;
    refreshProfile: () => Promise<AuthProfile | null>;
};

export type AuthProfile = {
    id: string;
    email: string;
    full_name: string | null;
    avatar_url: string | null;
    phone: string | null;
    timezone?: string | null;
};

const AuthContext = createContext<AuthConfig>({
    session: null,
    user: null,
    isCurrentAccount: () => false,
    initialized: false,
    profile: null,
    profileComplete: null,
    passwordRecoveryPending: false,
    clearPasswordRecovery: () => undefined,
    refreshProfile: async () => null,
});

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
    const [session, setSession] = useState<Session | null>(null);
    const [user, setUser] = useState<User | null>(null);
    const [initialized, setInitialized] = useState(false);
    const [profile, setProfile] = useState<AuthProfile | null>(null);
    const [profileComplete, setProfileComplete] = useState<boolean | null>(null);
    const [passwordRecoveryPending, setPasswordRecoveryPending] = useState(false);
    const clearPasswordRecovery = useCallback(() => setPasswordRecoveryPending(false), []);

    const profileRetryRef = useRef<{ timer: ReturnType<typeof setTimeout> | null; attempt: number }>({ timer: null, attempt: 0 });
    const cancelProfileRetry = useCallback(() => {
        if (profileRetryRef.current.timer) clearTimeout(profileRetryRef.current.timer);
        profileRetryRef.current = { timer: null, attempt: 0 };
    }, []);

    const activeProfileId = useRef<string | null>(null);
    const isCurrentAccount = useCallback((id: string) => !!id && activeProfileId.current === id, []);
    const loadProfile = useCallback(async function loadProfile(userId: string): Promise<AuthProfile | null> {
        if (activeProfileId.current !== userId) return null;
        if (profileRetryRef.current.timer) clearTimeout(profileRetryRef.current.timer);
        profileRetryRef.current.timer = null;
        const { data, error } = await supabase
            .from('profiles')
            .select('id, email, full_name, avatar_url, phone')
            .eq('id', userId)
            .maybeSingle();

        // A response for a previous account must not replace the current
        // profile or schedule retries after the session ended.
        if (activeProfileId.current !== userId) return null;
        if (error) {
            console.warn('[Auth] profile load failed', {
                code: error.code || null,
                detailsPresent: !!error.details,
            });
            // A failed read (often no connection) says nothing about the
            // profile: keep what is known and try again, instead of sending a
            // user who already has a name back to the name step.
            const attempt = profileRetryRef.current.attempt + 1;
            profileRetryRef.current.attempt = attempt;
            profileRetryRef.current.timer = setTimeout(() => {
                void loadProfile(userId);
            }, Math.min(15000, 1000 * 2 ** (attempt - 1)));
            return null;
        }

        profileRetryRef.current.attempt = 0;

        const nextProfile = (data || null) as AuthProfile | null;
        setProfile(nextProfile);
        setProfileComplete(!!nextProfile?.full_name?.trim());
        return nextProfile;
    }, []);

    const profileId = user?.id;
    const refreshProfile = useCallback(async () => {
        if (!profileId) return null;
        return loadProfile(profileId);
    }, [loadProfile, profileId]);

    useEffect(() => {
        let lastHandledUrl: string | null = null;

        const handleAuthRedirect = async (url: string) => {
            if (url === lastHandledUrl) return;
            const redirect = parseAuthRedirectUrl(url);
            if (!redirect) return;
            lastHandledUrl = url;

            try {
                if (redirect.errorCode) {
                    console.warn('[Auth] redirect rejected', {
                        code: redirect.errorCode,
                        type: redirect.type,
                    });
                    return;
                }

                if (redirect.code) {
                    const { error } = await supabase.auth.exchangeCodeForSession(redirect.code);
                    if (error) throw error;
                    if (redirect.type === 'recovery') setPasswordRecoveryPending(true);
                    return;
                }

                if (redirect.accessToken && redirect.refreshToken) {
                    const { error } = await supabase.auth.setSession({
                        access_token: redirect.accessToken,
                        refresh_token: redirect.refreshToken,
                    });
                    if (error) throw error;
                    if (redirect.type === 'recovery') setPasswordRecoveryPending(true);
                }
            } catch (error: any) {
                console.warn('[Auth] redirect session failed', {
                    name: error?.name || 'UnknownError',
                    status: typeof error?.status === 'number' ? error.status : null,
                    code: typeof error?.code === 'string' ? error.code : null,
                });
            }
        };

        void Linking.getInitialURL().then((url) => {
            if (url) void handleAuthRedirect(url);
        });
        const subscription = Linking.addEventListener('url', ({ url }) => {
            void handleAuthRedirect(url);
        });

        return () => subscription.remove();
    }, []);

    useEffect(() => {
        const syncLocale = async (userId: string) => {
            try {
                const locales = Localization.getLocales();
                if (locales && locales.length > 0) {
                    const { regionCode, languageCode } = locales[0];
                    await supabase
                        .from('profiles')
                        .update({
                            country_code: regionCode,
                            language_code: languageCode,
                            timezone: getDeviceTimeZone(),
                            last_seen: new Date().toISOString()
                        })
                        .eq('id', userId);
                }
            } catch (err) {
                console.warn('Error syncing locale/presence', err);
            }
        };

        const heartbeat = (userId: string) => {
            return setInterval(async () => {
                await supabase
                    .from('profiles')
                    .update({ last_seen: new Date().toISOString() })
                    .eq('id', userId);
            }, 1000 * 60 * 2); // 2 minutes
        };

        let interval: ReturnType<typeof setInterval> | undefined;
        let receivedAuthEvent = false;
        let disposed = false;

        supabase.auth.getSession().then(async ({ data: { session } }) => {
            if (disposed) return;
            if (receivedAuthEvent) {
                setInitialized(true);
                return;
            }
            activeProfileId.current = session?.user?.id ?? null;
            setDrivingAccount(activeProfileId.current);
            setSession(session);
            setUser(session?.user ?? null);
            if (session?.user) {
                await loadProfile(session.user.id);
                if (disposed) return;
                if (!receivedAuthEvent) {
                    syncLocale(session.user.id);
                    void sayHello(session.user.id);
                    interval = heartbeat(session.user.id);
                }
            } else {
                cancelProfileRetry();
                setProfile(null);
                setProfileComplete(null);
            }
            setInitialized(true);
        });

        const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
            const nextUserId = session?.user?.id || null;
            receivedAuthEvent = true;
            setDrivingAccount(event === 'SIGNED_OUT' ? null : nextUserId);
            if (event === 'SIGNED_OUT' || activeProfileId.current !== nextUserId) {
                clearPrivateFileReadCache();
                cancelProfileRetry();
                setProfile(null);
                setProfileComplete(null);
            }
            activeProfileId.current = nextUserId;
            if (event === 'PASSWORD_RECOVERY') setPasswordRecoveryPending(true);
            setSession(session);
            setUser(session?.user ?? null);
            if (event === 'SIGNED_OUT') {
                // The morning alarm says their name: it does not ring for the next person.
                stopBriefingAlarm();
                void clearOfflineMessageQueue().catch(() => {
                    console.warn('Unable to clear offline queue after sign-out');
                });
            }
            if (session?.user) {
                void loadProfile(session.user.id);
                syncLocale(session.user.id);
                void sayHello(session.user.id);
                if (interval) clearInterval(interval);
                interval = heartbeat(session.user.id);
            } else {
                if (interval) clearInterval(interval);
                cancelProfileRetry();
                setProfile(null);
                setProfileComplete(null);
            }
        });

        return () => {
            disposed = true;
            activeProfileId.current = null;
            setDrivingAccount(null);
            subscription.unsubscribe();
            if (interval) clearInterval(interval);
            cancelProfileRetry();
        };
    }, [cancelProfileRetry, loadProfile]);

    return (
        <AuthContext.Provider value={{
            session,
            user,
            isCurrentAccount,
            initialized,
            profile,
            profileComplete,
            passwordRecoveryPending,
            clearPasswordRecovery,
            refreshProfile,
        }}>
            {children}
        </AuthContext.Provider>
    );
};

export const useAuth = () => useContext(AuthContext);
