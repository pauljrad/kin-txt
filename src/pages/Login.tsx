import { useState, useEffect, forwardRef } from 'react';
import { motion } from 'framer-motion';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { AnimatedTitle } from '@/components/AnimatedTitle';
import { ThemeToggle } from '@/components/ThemeToggle';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/useAuth';
import { usePullGesture } from '@/hooks/usePullGesture';
import { supabase } from '@/integrations/supabase/client';
import { Capacitor } from '@capacitor/core';
import { z } from 'zod';

const emailSchema = z.string().email('Please enter a valid email address');
const passwordSchema = z.string().min(6, 'Password must be at least 6 characters');

const Login = forwardRef<HTMLDivElement>((_, ref) => {
  const navigate = useNavigate();
  const { user, isLoading: authLoading, signIn, signUp } = useAuth();
  const [email, setEmail] = useState('');
  const [confirmEmail, setConfirmEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [searchParams] = useSearchParams();
  const returnPath = searchParams.get('returnTo') === 'cinema' ? '/cinema' : '/home';
  const [isSignUp, setIsSignUp] = useState(searchParams.get('signup') === 'true');
  const [errors, setErrors] = useState<{ email?: string; confirmEmail?: string; password?: string; confirmPassword?: string }>({});
  const [isPongGameActive, setIsPongGameActive] = useState(false);
  const [isResetMode, setIsResetMode] = useState(false);
  const { resetPassword } = useAuth();
  const isNative = Capacitor.isNativePlatform();

  // Redirect if already logged in
  useEffect(() => {
    if (!authLoading && user) {
      navigate(returnPath, { replace: true });
    }
  }, [user, authLoading, navigate, returnPath]);

  // Use shared pull-down gesture hook
  usePullGesture(true);

  // Capture shared link ID if present
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const shareId = params.get('share_id');
    if (shareId) {
      localStorage.setItem('pending_share_id', shareId);
      toast.info("Login to view the shared TXT");
    }
  }, []);

  const validateForm = () => {
    const newErrors: { email?: string; confirmEmail?: string; password?: string; confirmPassword?: string } = {};

    const emailResult = emailSchema.safeParse(email);
    if (!emailResult.success) {
      newErrors.email = emailResult.error.errors[0].message;
    }

    const passwordResult = passwordSchema.safeParse(password);
    if (!passwordResult.success) {
      newErrors.password = passwordResult.error.errors[0].message;
    }

    // Sign-up collects both twice. There is no confirmation email to catch a
    // mistyped address, so a typo would lock the user out of their own account.
    if (isSignUp && !isResetMode) {
      if (confirmEmail !== email) {
        newErrors.confirmEmail = 'Email addresses do not match';
      }
      if (confirmPassword !== password) {
        newErrors.confirmPassword = 'Passwords do not match';
      }
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  // Handle email verification and checkout redirects
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    
    // 1. Handle Stripe checkout success
    if (params.get('checkout') === 'success') {
      toast.success("Payment Successful! 🎉", {
        description: "Your subscription is now active! Please check your email inbox and click the verification link to securely confirm your account before logging in.",
        duration: 10000,
      });
      window.history.replaceState({}, '', '/login');
    }

    // 2. Handle Email verification success
    if (params.get('verified') === 'true') {
      toast.success("Email Verified! ✅", {
        description: "Your account is fully verified. You can now log in securely.",
        duration: 8000,
      });
      window.history.replaceState({}, '', '/login');
    }
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!validateForm()) return;

    setIsLoading(true);

    try {
      if (isSignUp) {
        // We handle the verification link manually in the edge function, 
        // but we pass the redirect URL here just in case standard auth flows are used
        const { user: newUser, error } = await signUp(email, password, displayName || undefined);
        if (error) {
          if (error.message.includes('already registered')) {
            toast.error('This email is already registered. Please sign in instead.');
          } else {
            toast.error(error.message);
          }
          setIsLoading(false);
          return;
        }

        // Send welcome email (fire and forget - don't block signup)
        supabase.functions.invoke('send-welcome-email', {
          body: {
            email,
            displayName: displayName || undefined
          }
        }).catch(err => console.error('Welcome email failed:', err));

        // Send admin notification (fire and forget - don't block signup)
        if (newUser) {
          supabase.functions.invoke('notify-admin-signup', {
            body: {
              email,
              displayName: displayName || undefined,
              userId: newUser.id,
              createdAt: newUser.created_at
            }
          }).catch(err => console.error('Admin notification failed:', err));
        }

        if (isNative) {
          // Native: registration comes first, then the paywall. Email confirmation
          // is off in Supabase, so signUp returns a session; sign in explicitly
          // only as a fallback if it somehow didn't.
          const { data: { session } } = await supabase.auth.getSession();
          if (!session) {
            const { error: signInError } = await signIn(email, password);
            if (signInError) {
              toast.error(signInError.message);
              setIsLoading(false);
              return;
            }
          }
          toast.success('Account created!');
          navigate('/home?showPaywall=true');
        } else {
          toast.success('Account created! Please check your email to verify your account.');

          // Force sign out to ensure they verify email first
          await supabase.auth.signOut();

          // Reset form or show specific UI
          setIsSignUp(false);
          setPassword('');
          setConfirmEmail('');
          setConfirmPassword('');
          // navigate('/home') removed to prevent auto-login
        }
      } else {
        const { error } = await signIn(email, password);
        if (error) {
          if (error.message.includes('Invalid login credentials')) {
            toast.error('Invalid email or password');
          } else {
            toast.error(error.message);
          }
          setIsLoading(false);
          return;
        }
        
        // Ensure successful login gives a smooth transition
        toast.success('Welcome back to KiN-TXT');
        // Let the useEffect handle navigation to give the toast half a sec to pop
      }
    } catch (err) {
      toast.error('An unexpected error occurred');
      setIsLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    
    const emailResult = emailSchema.safeParse(email);
    if (!emailResult.success) {
      setErrors({ email: emailResult.error.errors[0].message });
      return;
    }

    setIsLoading(true);
    try {
      const { error } = await resetPassword(email);
      if (error) {
        toast.error(error.message);
        setIsLoading(false);
        return;
      }
      
      toast.success('Reset link sent! 📧', {
        description: 'Please check your inbox for instructions to reset your password.',
        duration: 8000,
      });
      setIsResetMode(false);
      setIsLoading(false);
    } catch (err) {
      toast.error('An unexpected error occurred');
      setIsLoading(false);
    }
  };

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-pulse text-muted-foreground">Loading...</div>
      </div>
    );
  }

  return (
    <div className="min-h-[100svh] relative bg-background overflow-hidden flex flex-col">
      <ThemeToggle />

      <motion.button
        initial={{ opacity: 0, x: -10 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.4 }}
        onClick={() => navigate('/')}
        className="absolute left-4 z-50 flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
        style={{ top: 'calc(1rem + env(safe-area-inset-top, 0px))' }}
      >
        <ArrowLeft className="w-4 h-4" />
        Back
      </motion.button>

      <div className="flex-1 flex flex-col items-center justify-start sm:justify-center px-4 pt-44 sm:pt-12">
        {/* Animated Title */}
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.2 }}
          className="text-center mb-12"
        >
          <AnimatedTitle onGameStateChange={setIsPongGameActive} />
        </motion.div>

        {/* Login/Signup Form */}
        <motion.form
          initial={{ opacity: 0, y: 20 }}
          animate={{
            opacity: isPongGameActive ? 0 : 1,
            y: 0,
            filter: isPongGameActive ? 'blur(6px)' : 'blur(0px)',
          }}
          transition={{ duration: 0.4, delay: isPongGameActive ? 0 : 0.4 }}
          onSubmit={isResetMode ? handleResetPassword : handleSubmit}
          className="w-full max-w-sm space-y-4"
          style={{ pointerEvents: isPongGameActive ? 'none' : 'auto' }}
        >
          {isResetMode && (
             <div className="text-center mb-4">
              <h1 className="text-xl font-medium tracking-tight">Reset Password</h1>
              <p className="text-sm text-muted-foreground mt-1">Enter your email and we'll send you a link to reset your password.</p>
            </div>
          )}

          {isSignUp && !isResetMode && (
            <div className="space-y-1">
              <Input
                type="text"
                placeholder="Display Name (optional)"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="h-12 text-center bg-card/50 border-border/50 focus:border-foreground/30"
                autoComplete="name"
              />
            </div>
          )}

          <div className="space-y-1">
            <Input
              type="email"
              placeholder="Email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setErrors(prev => ({ ...prev, email: undefined }));
              }}
              className={`h-12 text-center bg-card/50 border-border/50 focus:border-foreground/30 ${errors.email ? 'border-destructive' : ''}`}
              autoComplete="email"
            />
            {errors.email && (
              <p className="text-xs text-destructive text-center">{errors.email}</p>
            )}
          </div>

          {isSignUp && !isResetMode && (
            <div className="space-y-1">
              <Input
                type="email"
                placeholder="Confirm Email"
                value={confirmEmail}
                onChange={(e) => {
                  setConfirmEmail(e.target.value);
                  setErrors(prev => ({ ...prev, confirmEmail: undefined }));
                }}
                onPaste={(e) => e.preventDefault()}
                className={`h-12 text-center bg-card/50 border-border/50 focus:border-foreground/30 ${errors.confirmEmail ? 'border-destructive' : ''}`}
                autoComplete="off"
              />
              {errors.confirmEmail && (
                <p className="text-xs text-destructive text-center">{errors.confirmEmail}</p>
              )}
            </div>
          )}

          {!isResetMode && (
            <div className="space-y-1">
              <Input
                type="password"
                placeholder="Password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setErrors(prev => ({ ...prev, password: undefined }));
                }}
                className={`h-12 text-center bg-card/50 border-border/50 focus:border-foreground/30 ${errors.password ? 'border-destructive' : ''}`}
                autoComplete={isSignUp ? 'new-password' : 'current-password'}
              />
              {errors.password && (
                <p className="text-xs text-destructive text-center">{errors.password}</p>
              )}
            </div>
          )}

          {isSignUp && !isResetMode && (
            <div className="space-y-1">
              <Input
                type="password"
                placeholder="Confirm Password"
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  setErrors(prev => ({ ...prev, confirmPassword: undefined }));
                }}
                className={`h-12 text-center bg-card/50 border-border/50 focus:border-foreground/30 ${errors.confirmPassword ? 'border-destructive' : ''}`}
                autoComplete="new-password"
              />
              {errors.confirmPassword && (
                <p className="text-xs text-destructive text-center">{errors.confirmPassword}</p>
              )}
            </div>
          )}

          {!isSignUp && !isResetMode && (
            <div className="text-center">
              <button
                type="button"
                onClick={() => setIsResetMode(true)}
                className="text-xs text-muted-foreground hover:text-foreground transition-colors"
              >
                Forgot your password?
              </button>
            </div>
          )}

          <Button
            type="submit"
            disabled={isLoading || !email || (!isResetMode && !password)}
            className="w-full h-12 text-base"
          >
            {isLoading 
              ? (isResetMode ? 'Sending link...' : (isSignUp ? 'Signing up to Pro...' : 'Signing in...'))
              : (isResetMode ? 'Send Reset Link' : (isSignUp ? 'Sign Up to Pro' : 'Sign In'))
            }
          </Button>

          <div className="text-center pt-1">
            {isResetMode ? (
              <button
                type="button"
                onClick={() => setIsResetMode(false)}
                className="text-sm text-muted-foreground hover:text-foreground transition-colors underline underline-offset-2"
              >
                Back to Login
              </button>
            ) : isNative ? (
              // Native: reveal the sign-up form in place. Sending the user to
              // /pricing here would drop them on the paywall with no way to
              // create the credentials they need afterwards.
              <button
                type="button"
                onClick={() => {
                  setIsSignUp((prev) => !prev);
                  setConfirmEmail('');
                  setConfirmPassword('');
                  setErrors({});
                }}
                className="text-sm text-muted-foreground hover:text-foreground transition-colors"
              >
                {isSignUp ? (
                  <>
                    Already have an account?{' '}
                    <span className="underline underline-offset-2 text-foreground">Sign in →</span>
                  </>
                ) : (
                  <>
                    New to KiN-TXT?{' '}
                    <span className="underline underline-offset-2 text-foreground">Sign Up to Pro →</span>
                  </>
                )}
              </button>
            ) : isSignUp ? (
              <button
                type="button"
                onClick={() => {
                  setIsSignUp(false);
                  setConfirmEmail('');
                  setConfirmPassword('');
                  setErrors({});
                  navigate('/login', { replace: true });
                }}
                className="text-sm text-muted-foreground hover:text-foreground transition-colors"
              >
                Already have an account?{' '}
                <span className="underline underline-offset-2 text-foreground">Sign in →</span>
              </button>
            ) : (
              <Link
                to="/pricing"
                className="text-sm text-muted-foreground hover:text-foreground transition-colors"
              >
                New to KiN-TXT?{' '}
                <span className="underline underline-offset-2 text-foreground">Sign Up to Pro →</span>
              </Link>
            )}
          </div>
        </motion.form>
      </div>
    </div>
  );
});

Login.displayName = 'Login';

export default Login;
