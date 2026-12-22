import React from 'react';
import { FlipbookApp } from '@flipbook/core';

export const App: React.FC = () => {
  return (
    <FlipbookApp
      enforceSessionExpiry={true}
      defaultExpiryPolicy="24h"
      uploadSubtitle="Turn any PDF into a clean, interactive reader."
    />
  );
};
