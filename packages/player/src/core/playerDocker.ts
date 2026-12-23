/**
 * PlayerDocker 注册表。
 *
 * core 层（VideoPlayer）只负责渲染调度，不直接依赖 components 层的
 * PlayerDocker：否则打包时 core 与 ui 形成运行时循环依赖，无法拆成独立
 * chunk。包入口（src/index.ts）在模块初始化时把 PlayerDocker 注册进来，
 * core 侧通过 getPlayerDocker() 取用。
 */
import type { PlayerDocker } from "../components/PlayerDocker";

export type PlayerDockerComponent = typeof PlayerDocker;

let playerDocker: PlayerDockerComponent | undefined;

export function registerPlayerDocker(component: PlayerDockerComponent): void {
  playerDocker = component;
}

export function getPlayerDocker(): PlayerDockerComponent {
  if (!playerDocker) {
    throw new Error(
      "PlayerDocker 未注册：请从包入口 nova-video-player 导入播放器（不要深层导入 dist/chunks）",
    );
  }
  return playerDocker;
}
