import { SignIn } from '@clerk/clerk-react';

export default function ClerkSignInBox() {
  return (
    <SignIn
      routing="hash"
      appearance={{
        variables: {
          colorPrimary: '#257AAD',
          colorText: '#13222E',
          colorTextSecondary: '#4E6373',
          colorBackground: '#FFFFFF',
          colorInputBackground: '#FFFFFF',
          colorInputText: '#13222E',
          borderRadius: '10px',
          fontFamily: '"Plus Jakarta Sans Variable", system-ui, sans-serif',
        },
        elements: {
          rootBox: 'w-full flex justify-center',
          card: 'shadow-dialog border border-white/60 rounded-[12px] w-full',
        },
      }}
    />
  );
}
