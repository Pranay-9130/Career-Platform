import { useCallback, useEffect, useState } from 'react';
import { getInstallState, promptInstall, subscribeInstallState } from '@/services/installApp';

export default function useInstallApp() {
  const [state, setState] = useState(getInstallState);
  useEffect(() => subscribeInstallState(() => setState(getInstallState())), []);
  const install = useCallback(() => promptInstall(), []);
  return { ...state, install };
}
