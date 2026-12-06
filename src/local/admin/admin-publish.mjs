import { livePublishStatus, publishLive, PUBLISH_CONFIRMATION, PUBLISH_WARNING } from '../live-publish.mjs';

export const LIVE_STATUS_PATH = '/api/admin/live/status';
export const LIVE_PUBLISH_PATH = '/api/admin/live/publish';

export function createLivePublishJob(options) {
  let remote = null, current = null;
  return {
    async status({ refresh }) {
      if ((refresh || remote === null) && current?.state !== 'running') remote = await livePublishStatus(options);
      return { ...remote, job: current, confirmation: PUBLISH_CONFIRMATION, warning: PUBLISH_WARNING };
    },
    start(input) {
      if (current?.state === 'running') return { status: 409, message: 'A live publish job is already running.' };
      if (input.mode !== 'check' && input.mode !== 'publish') return { status: 400, message: 'Select Check or Publish to live.' };
      const dryRun = input.mode === 'check';
      if (!dryRun && input.confirm !== PUBLISH_CONFIRMATION) return { status: 400, message: 'Type the confirmation phrase to publish.' };
      const job = { state: 'running', lines: [] };
      current = job;
      void publishLive({
        ...options, dryRun, confirm: async () => input.confirm,
        report: (line) => job.lines.push(line),
      }).then(() => {
        remote = null;
        job.state = 'succeeded';
      }, (error) => {
        remote = null;
        job.lines.push(error.message);
        job.state = 'failed';
      });
      return { status: 202 };
    },
  };
}
