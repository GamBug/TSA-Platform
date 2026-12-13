// Run only by the deploy account as the Bank service user via SSH.
import net from 'node:net';
const channel = net.connect('/var/lib/tsa/bank.sock');
channel.on('error', () => { process.exitCode = 1; process.stdin.destroy(); });
process.stdin.pipe(channel).pipe(process.stdout);
