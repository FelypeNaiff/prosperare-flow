const LEGACY_PRIVATE_API_CACHE = 'apis';
const workerScope = globalThis as unknown as {
  addEventListener: (
    type: 'activate',
    listener: (event: { waitUntil(promise: Promise<unknown>): void }) => void,
  ) => void;
};

workerScope.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.delete(LEGACY_PRIVATE_API_CACHE),
  );
});
