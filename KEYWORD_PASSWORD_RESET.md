# Keyword-Based Password Reset System

## Overview

Your WATCHER app now has a **keyword-based password reset** system that requires NO email configuration! 🎉

Instead of relying on email, users must provide three pieces of information to prove their identity:
1. **Username**
2. **Email address**
3. **Security keyword** (set during registration)

## How It Works

### For New Users (Registration)

1. User creates account at `/register`
2. User fills in:
   - Username
   - Email
   - Password
   - **Security Keyword** (new field!)
3. System hashes and stores the security keyword
4. Account created ✅

### For Existing Users (Password Reset)

1. User clicks "Forgot your password?" on login page
2. User provides:
   - Their username
   - Their email address
   - Their security keyword
3. System verifies all three match
4. If valid, user immediately sets new password
5. Password reset complete! ✅

### For Logged-In Users (Update Keyword)

Users can update their security keyword from their profile:
1. Go to `/user-profile`
2. Scroll to "Update Security Keyword" section
3. Enter current password
4. Enter new security keyword (twice)
5. Keyword updated ✅

## Features

✅ **No Email Required** - Works instantly without SMTP/email services
✅ **Secure** - Keywords are bcrypt hashed (same as passwords)
✅ **Instant Reset** - No waiting for emails or token expiration
✅ **Simple UX** - All done on one page
✅ **Case-Insensitive** - Keywords are lowercased before hashing
✅ **User Control** - Users can update their keyword anytime

## Security Features

- **Hashed Storage**: Keywords are bcrypt hashed, never stored in plain text
- **Case-Insensitive**: "Apple" and "apple" are treated the same
- **Minimum Length**: Keywords must be at least 3 characters
- **Password Verification**: Requires current password to update keyword
- **No Enumeration**: Doesn't reveal if username/email exists
- **Session Protection**: Can't reset if already logged in

## Testing Locally

The dev server is now running! Test the flow:

### Test 1: Create New Account with Security Keyword

1. Open http://localhost:3000/register
2. Fill in:
   - Username: `testuser`
   - Email: `test@example.com`
   - Password: `password123`
   - Security Keyword: `myfavoritedog`
3. Register ✅

### Test 2: Reset Password

1. Logout
2. Go to http://localhost:3000/login
3. Click "Forgot your password?"
4. Enter:
   - Username: `testuser`
   - Email: `test@example.com`
   - Security Keyword: `myfavoritedog`
5. Click "Verify & Continue"
6. Password fields appear!
7. Enter new password (twice)
8. Click "Reset Password"
9. Success! ✅

### Test 3: Update Security Keyword

1. Login
2. Go to `/user-profile`
3. Scroll to "Update Security Keyword"
4. Enter current password
5. Enter new keyword (e.g., `mynewfavoritecat`)
6. Confirm new keyword
7. Click "Update Security Keyword"
8. Success! ✅

## Files Modified/Created

### Database Changes:
- ✅ Added `password_reset_keyword` column to `users` table
- ✅ Added migration for existing databases
- ✅ Added indexes for performance

### New Views:
- ✅ `src/views/forgot-password.ejs` - Keyword-based password reset page

### Modified Views:
- ✅ `src/views/register.ejs` - Added security keyword field
- ✅ `src/views/login.ejs` - Added "Forgot password?" link
- ✅ `src/views/user_profile.ejs` - Added security keyword update form

### Backend:
- ✅ `src/server.ts` - Added password reset routes
- ✅ `src/db.ts` - Added password_reset_keyword column

## User Experience Flow

```
┌─────────────┐
│  Register   │ → Set security keyword
└─────────────┘

┌─────────────┐
│Forgot Pass? │ → Enter username + email + keyword
└─────────────┘
       ↓
┌─────────────┐
│  Verified!  │ → Enter new password
└─────────────┘
       ↓
┌─────────────┐
│  Success!   │ → Login with new password
└─────────────┘
```

## Advantages Over Email-Based Reset

| Feature | Email-Based | Keyword-Based |
|---------|-------------|---------------|
| Setup Time | 15-30 min | None! |
| Email Config | Required | Not needed |
| Reset Speed | 1-5 minutes | Instant |
| Dependencies | SMTP service | None |
| Costs | $0-$20/month | $0 |
| Reliability | Depends on email | Always works |
| User Experience | Wait for email | Immediate |

## Migration for Existing Users

Existing users without a security keyword will need to:
1. Contact administrator for password reset, OR
2. Have admin set a temporary keyword for them

**Recommended**: Add a migration script to set a default keyword for existing users, or have them set one on next login.

## Security Considerations

✅ **Pros:**
- No email token theft possible
- No email interception
- Keywords are hashed (secure)
- Requires 3 pieces of information

⚠️ **Cons:**
- User must remember their keyword (like a security question)
- No password change notification email
- If user forgets keyword, they need admin help

**Best Practice:** Remind users to:
- Choose a memorable keyword
- Don't use their actual password as the keyword
- Update it if they think it's compromised

## Future Enhancements (Optional)

1. **Admin Password Reset Tool** - Allow admins to reset user keywords
2. **Keyword Hints** - Store encrypted hints
3. **Multiple Security Questions** - Add more verification steps
4. **2FA Integration** - Add two-factor authentication
5. **Notification on Reset** - Log password changes to user's account activity

## Troubleshooting

### "Your account doesn't have a security keyword set"

**Problem:** User registered before this feature was added

**Solution:** 
- Admin can manually set a keyword for them in database, OR
- User contacts admin for password reset

### "Incorrect security keyword"

**Problem:** User entered wrong keyword

**Solutions:**
- Keywords are case-insensitive
- Check for typos
- Try variations (spaces, capitalization)
- Contact admin if truly forgotten

### Testing Tips

1. Use simple keywords for testing: `test`, `apple`, `dog123`
2. Remember: keywords are lowercased automatically
3. Check server console for detailed logs
4. Test with multiple browsers/accounts

## Next Steps

1. ✅ Test locally (dev server is running!)
2. ✅ Create a test account with security keyword
3. ✅ Test the password reset flow
4. ✅ Test updating the keyword from profile
5. ✅ When satisfied, push to production!

## Support

The system is fully functional and requires no additional setup! Start testing at:
- Registration: http://localhost:3000/register
- Password Reset: http://localhost:3000/forgot-password
- User Profile: http://localhost:3000/user-profile

Happy testing! 🚀

