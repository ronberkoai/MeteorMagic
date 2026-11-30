import Phaser from 'phaser';
import { addSingle, Ctx, radial, rr } from './textures';

/** Art for the late game: astral shards, puzzle pieces, portals, shades and the bosses. All procedural. */

function shard(color: string, light: string, glow: string, mark: (ctx: Ctx) => void) {
  return (ctx: Ctx) => {
    radial(ctx, 14, 16, 14, [
      [0, glow],
      [1, 'rgba(0,0,0,0)'],
    ]);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(14, 1);
    ctx.lineTo(24, 14);
    ctx.lineTo(14, 31);
    ctx.lineTo(4, 14);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = light;
    mark(ctx);
  };
}

export function astralTextures(scene: Phaser.Scene) {
  addSingle(scene, 'shard_moon', 28, 32, shard('#cfd6ff', '#5d66b8', 'rgba(220,230,255,0.9)', (ctx) => {
    ctx.beginPath();
    ctx.arc(14, 15, 6, 0.6, Math.PI * 2 - 0.6);
    ctx.arc(17, 15, 5, Math.PI * 2 - 0.9, 0.9, true);
    ctx.fill();
  }));
  addSingle(scene, 'shard_sky', 28, 32, shard('#ffe9a0', '#ffffff', 'rgba(255,240,170,0.95)', (ctx) => {
    for (let i = 0; i < 3; i++) ctx.fillRect(9 + i * 4, 6, 2, 16);
  }));
  addSingle(scene, 'shard_shadow', 28, 32, shard('#3a2a5a', '#a98cff', 'rgba(150,110,255,0.8)', (ctx) => {
    ctx.beginPath();
    ctx.arc(14, 11, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(11, 14, 6, 9);
  }));
  addSingle(scene, 'shard_titan', 28, 32, shard('#d9722a', '#ffe0a0', 'rgba(255,150,60,0.85)', (ctx) => {
    ctx.fillRect(8, 12, 12, 3);
    ctx.fillRect(12, 8, 4, 14);
  }));

  addSingle(scene, 'iron', 32, 32, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 32, 32);
    g.addColorStop(0, '#7d828c');
    g.addColorStop(1, '#3e4148');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 32, 32);
    ctx.strokeStyle = '#2a2c31';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, 30, 30);
    ctx.beginPath();
    ctx.moveTo(1, 1);
    ctx.lineTo(31, 31);
    ctx.moveTo(31, 1);
    ctx.lineTo(1, 31);
    ctx.stroke();
    ctx.fillStyle = '#b8bcc6';
    for (const [x, y] of [[4, 4], [26, 4], [4, 26], [26, 26]]) ctx.fillRect(x, y, 3, 3);
  });

  const rune = (lit: boolean, wrong = false) => (ctx: Ctx) => {
    if (lit || wrong) radial(ctx, 16, 22, 18, [[0, wrong ? 'rgba(255,80,80,0.7)' : 'rgba(255,220,130,0.8)'], [1, 'rgba(0,0,0,0)']]);
    ctx.fillStyle = '#5b5270';
    rr(ctx, 6, 8, 20, 38, 4);
    ctx.fill();
    ctx.fillStyle = '#463e58';
    ctx.fillRect(4, 40, 24, 8);
    ctx.strokeStyle = wrong ? '#ff6a6a' : lit ? '#ffe39a' : '#9a8cd8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(16, 14);
    ctx.lineTo(22, 24);
    ctx.lineTo(16, 34);
    ctx.lineTo(10, 24);
    ctx.closePath();
    ctx.moveTo(16, 18);
    ctx.lineTo(16, 30);
    ctx.stroke();
  };
  addSingle(scene, 'rune', 32, 48, rune(false));
  addSingle(scene, 'rune_on', 32, 48, rune(true));
  addSingle(scene, 'rune_wrong', 32, 48, rune(false, true));

  const plate = (on: boolean) => (ctx: Ctx) => {
    ctx.fillStyle = '#3a3448';
    rr(ctx, 1, on ? 6 : 3, 30, 7, 2);
    ctx.fill();
    ctx.fillStyle = on ? '#b49cff' : '#6c6090';
    ctx.fillRect(6, on ? 7 : 4, 20, 2);
  };
  addSingle(scene, 'plate', 32, 14, plate(false));
  addSingle(scene, 'plate_on', 32, 14, plate(true));

  addSingle(scene, 'phantom', 32, 12, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 0, 12);
    g.addColorStop(0, 'rgba(220,235,255,0.95)');
    g.addColorStop(1, 'rgba(140,170,255,0.25)');
    ctx.fillStyle = g;
    rr(ctx, 1, 1, 30, 10, 3);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fillRect(5, 3, 8, 1.5);
    ctx.fillRect(18, 3, 4, 1.5);
  });

  addSingle(scene, 'portal', 64, 96, (ctx) => {
    for (let i = 5; i >= 0; i--) {
      ctx.strokeStyle = `rgba(${150 + i * 18},${130 + i * 15},255,${0.25 + i * 0.12})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(32, 48, 10 + i * 4, 20 + i * 4.5, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    radial(ctx, 32, 48, 22, [[0, 'rgba(255,255,255,0.9)'], [0.4, 'rgba(160,140,255,0.6)'], [1, 'rgba(60,40,160,0)']]);
  });

  addSingle(scene, 'beam', 120, 512, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 120, 0);
    g.addColorStop(0, 'rgba(255,245,200,0)');
    g.addColorStop(0.3, 'rgba(255,245,200,0.55)');
    g.addColorStop(0.5, 'rgba(255,255,240,0.9)');
    g.addColorStop(0.7, 'rgba(255,245,200,0.55)');
    g.addColorStop(1, 'rgba(255,245,200,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 120, 512);
  });

  addSingle(scene, 'shade', 40, 48, (ctx) => {
    radial(ctx, 20, 22, 20, [[0, 'rgba(40,20,70,0.95)'], [0.7, 'rgba(30,10,60,0.7)'], [1, 'rgba(20,0,40,0)']]);
    ctx.fillStyle = '#1a0f2c';
    ctx.beginPath();
    ctx.moveTo(8, 46);
    ctx.quadraticCurveTo(6, 10, 20, 6);
    ctx.quadraticCurveTo(34, 10, 32, 46);
    ctx.lineTo(26, 40);
    ctx.lineTo(20, 46);
    ctx.lineTo(14, 40);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ff5ad0';
    ctx.fillRect(14, 18, 4, 3);
    ctx.fillRect(23, 18, 4, 3);
  });

  addSingle(scene, 'shadowbolt', 18, 18, (ctx) =>
    radial(ctx, 9, 9, 9, [[0, 'rgba(255,240,255,1)'], [0.4, 'rgba(170,120,255,1)'], [1, 'rgba(80,30,200,0)']]),
  );
  addSingle(scene, 'bossbolt', 22, 22, (ctx) =>
    radial(ctx, 11, 11, 11, [[0, 'rgba(255,255,220,1)'], [0.4, 'rgba(255,120,40,1)'], [1, 'rgba(200,20,0,0)']]),
  );

  // Ember Wyrm: head and body segments
  addSingle(scene, 'wyrm_head', 64, 48, (ctx) => {
    radial(ctx, 32, 24, 30, [[0, 'rgba(255,150,60,0.5)'], [1, 'rgba(255,80,0,0)']]);
    ctx.fillStyle = '#8a2a14';
    ctx.beginPath();
    ctx.moveTo(6, 24);
    ctx.quadraticCurveTo(20, 4, 46, 10);
    ctx.lineTo(62, 22);
    ctx.lineTo(46, 30);
    ctx.quadraticCurveTo(22, 46, 6, 24);
    ctx.fill();
    ctx.fillStyle = '#d8501e';
    ctx.beginPath();
    ctx.moveTo(14, 18);
    ctx.lineTo(10, 2);
    ctx.lineTo(24, 12);
    ctx.fill();
    ctx.fillStyle = '#ffe26a';
    ctx.fillRect(40, 15, 6, 4);
    ctx.fillStyle = '#ffb347';
    ctx.fillRect(50, 25, 12, 2);
  });
  addSingle(scene, 'wyrm_seg', 40, 40, (ctx) => {
    radial(ctx, 20, 20, 20, [[0, 'rgba(255,140,50,0.45)'], [1, 'rgba(255,80,0,0)']]);
    ctx.fillStyle = '#7a2412';
    ctx.beginPath();
    ctx.arc(20, 20, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#c4461a';
    ctx.beginPath();
    ctx.moveTo(14, 9);
    ctx.lineTo(20, 0);
    ctx.lineTo(26, 9);
    ctx.fill();
  });

  // Shade Colossus
  addSingle(scene, 'colossus', 120, 150, (ctx) => {
    radial(ctx, 60, 80, 70, [[0, 'rgba(60,30,110,0.85)'], [1, 'rgba(20,0,50,0)']]);
    ctx.fillStyle = '#160c26';
    ctx.beginPath();
    ctx.moveTo(22, 150);
    ctx.quadraticCurveTo(10, 60, 40, 34);
    ctx.quadraticCurveTo(60, 14, 80, 34);
    ctx.quadraticCurveTo(110, 60, 98, 150);
    ctx.closePath();
    ctx.fill();
    // arms
    ctx.beginPath();
    ctx.moveTo(30, 60);
    ctx.quadraticCurveTo(0, 90, 8, 128);
    ctx.lineTo(20, 124);
    ctx.quadraticCurveTo(22, 96, 38, 78);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(90, 60);
    ctx.quadraticCurveTo(120, 90, 112, 128);
    ctx.lineTo(100, 124);
    ctx.quadraticCurveTo(98, 96, 82, 78);
    ctx.fill();
    ctx.fillStyle = '#ff5ad0';
    ctx.fillRect(46, 44, 8, 5);
    ctx.fillRect(66, 44, 8, 5);
  });

  // Meteor Machine: body, core and armour plates
  addSingle(scene, 'machine', 160, 230, (ctx) => {
    ctx.fillStyle = '#2c2420';
    rr(ctx, 20, 20, 130, 210, 10);
    ctx.fill();
    ctx.fillStyle = '#3e332c';
    rr(ctx, 30, 30, 110, 190, 8);
    ctx.fill();
    ctx.fillStyle = '#56463a';
    for (let y = 40; y < 220; y += 24) ctx.fillRect(30, y, 110, 3);
    // cannons
    ctx.fillStyle = '#1a1512';
    rr(ctx, 0, 40, 40, 20, 5);
    ctx.fill();
    rr(ctx, 0, 170, 40, 20, 5);
    ctx.fill();
    ctx.fillStyle = '#ff6a2a';
    ctx.fillRect(2, 46, 5, 8);
    ctx.fillRect(2, 176, 5, 8);
    // chimney
    ctx.fillStyle = '#1a1512';
    ctx.fillRect(100, 0, 26, 30);
  });
  addSingle(scene, 'core', 64, 64, (ctx) => {
    radial(ctx, 32, 32, 32, [[0, 'rgba(255,255,230,1)'], [0.3, 'rgba(255,190,90,1)'], [0.6, 'rgba(255,90,30,0.85)'], [1, 'rgba(120,20,0,0)']]);
    ctx.strokeStyle = 'rgba(255,240,200,0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(32, 32, 14, 0, Math.PI * 2);
    ctx.stroke();
  });
  addSingle(scene, 'armor', 80, 80, (ctx) => {
    ctx.fillStyle = '#5d636e';
    rr(ctx, 4, 4, 72, 72, 8);
    ctx.fill();
    ctx.strokeStyle = '#2a2c31';
    ctx.lineWidth = 3;
    ctx.strokeRect(10, 10, 60, 60);
    ctx.fillStyle = '#b8bcc6';
    for (const [x, y] of [[12, 12], [62, 12], [12, 62], [62, 62]]) ctx.fillRect(x, y, 5, 5);
  });

  // perspective level props
  addSingle(scene, 'rock3d', 96, 96, (ctx) => {
    radial(ctx, 48, 50, 46, [[0, 'rgba(120,100,160,1)'], [0.8, 'rgba(60,45,90,1)'], [1, 'rgba(30,20,50,0)']]);
    ctx.fillStyle = 'rgba(255,200,120,0.6)';
    ctx.fillRect(36, 30, 10, 4);
    ctx.fillRect(56, 58, 8, 3);
  });
  addSingle(scene, 'arch3d', 128, 48, (ctx) => {
    ctx.fillStyle = '#6a5a8a';
    rr(ctx, 2, 18, 124, 28, 6);
    ctx.fill();
    ctx.fillStyle = '#ffcf7a';
    ctx.fillRect(10, 24, 108, 4);
    ctx.fillStyle = '#3a2e52';
    ctx.fillRect(2, 40, 124, 6);
  });
  addSingle(scene, 'gate3d', 120, 140, (ctx) => {
    ctx.strokeStyle = '#ffe39a';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(10, 140);
    ctx.lineTo(10, 40);
    ctx.quadraticCurveTo(60, -10, 110, 40);
    ctx.lineTo(110, 140);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,230,150,0.15)';
    ctx.fill();
  });
}
