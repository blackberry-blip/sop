import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { supabase, phoneToEmail } from './supabase';
import { isWorkerArchived } from './workerArchive.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [profileError, setProfileError] = useState(null);
  const [profileCheckedForId, setProfileCheckedForId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [retryCount, setRetryCount] = useState(0);

  // Load current session on mount and subscribe to changes
  useEffect(() => {
    let mounted = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      if (!data.session) setLoading(false);
    }).catch(() => {
      if (!mounted) return;
      setLoading(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
      if (!newSession) {
        setProfile(null);
        setProfileError(null);
        setProfileCheckedForId(null);
        setLoading(false);
      }
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  // Whenever user ID changes (or user retries), fetch the profile row
  const userId = session?.user?.id || null;

  useEffect(() => {
    if (!userId) {
      setProfile(null);
      setProfileError(null);
      setProfileCheckedForId(null);
      return;
    }

    let active = true;
    const isSameUser = profileCheckedForId === userId;
    if (!isSameUser || retryCount > 0) {
      setLoading(true);
    }
    setProfileError(null);

    const fetchProfile = async () => {
      try {
        const { data, error } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', userId)
          .maybeSingle();

        if (!active) return;

        if (error && error.code !== 'PGRST116') {
          console.error('Profile fetch failed:', error);
          setProfileError(error);
          setProfile(null);
        } else if (data && isWorkerArchived(data)) {
          await supabase.auth.signOut();
          setProfile(null);
          setProfileError(new Error('This account has been archived. Ask your manager to restore access.'));
        } else {
          setProfile(data || null);
          setProfileError(null);
        }
      } catch (err) {
        if (!active) return;
        console.error('Profile fetch threw:', err);
        setProfileError(err instanceof Error ? err : new Error(String(err || 'Profile lookup failed')));
        setProfile(null);
      } finally {
        if (active) {
          setProfileCheckedForId(userId);
          setLoading(false);
        }
      }
    };

    fetchProfile();

    return () => {
      active = false;
    };
  }, [userId, retryCount]); // eslint-disable-line react-hooks/exhaustive-deps

  const retryProfile = useCallback(() => {
    setRetryCount((n) => n + 1);
  }, []);

  const signIn = async (phone, password) => {
    const email = phoneToEmail(phone);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    return { error };
  };

  const signOut = async () => {
    await supabase.auth.signOut();
  };

  const profileLoading = Boolean(userId && profileCheckedForId !== userId && !profileError);

  return (
    <AuthContext.Provider
      value={{
        session,
        profile,
        profileError,
        retryProfile,
        loading: loading || profileLoading,
        signIn,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
