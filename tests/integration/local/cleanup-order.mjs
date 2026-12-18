// Test cleanup that runs in reverse order of registration, so a demo or a PostgreSQL cluster stops before the folder it
// writes into is removed, and that runs every step even when an earlier one fails. node:test runs t.after hooks in
// registration order and skips the rest once one throws: a folder removed under a running cluster could fail with
// ENOTEMPTY and leave the cluster running, and the test file then never ended.

/** Returns `cleanup(step)`; the steps run after the test, newest first, and the first failure is reported. */
export function cleanupInReverse(t) {
  const steps = [];
  t.after(async () => {
    let failure = null;
    for (const step of steps.reverse()) {
      try {
        await step();
      } catch (error) {
        failure ??= error;
      }
    }
    if (failure) throw failure;
  });
  return (step) => { steps.push(step); };
}
