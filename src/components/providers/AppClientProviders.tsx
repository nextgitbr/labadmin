'use client';

import React from 'react';
import { SidebarProvider } from '@/context/SidebarContext';
import { ThemeProvider } from '@/context/ThemeContext';
import BrandHeadEffects from '@/components/branding/BrandHeadEffects';

export default function AppClientProviders({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider>
      <SidebarProvider>
        <BrandHeadEffects />
        {children}
      </SidebarProvider>
    </ThemeProvider>
  );
}
