package org.ngicollective.ftcsim.dashboard;

/**
 * A dashboard started with no robot config, and how it gets a robot.
 *
 * <p>The simulator has no safe default robot: a guessed wheel radius makes every distance a lie,
 * so a session with no robot config cannot build a robot at all. Rather than refuse to start, the
 * dashboard serves the config builder with a backend that has no robot
 * ({@link SetupDashboardBackend}) and says so in {@code config/list}, which sends the browser to
 * the builder. Once a save through the builder makes {@link #robot}
 * {@linkplain org.ngicollective.ftcsim.sim.RobotConfigStore#check() present}, {@link #starter}
 * builds the real session and the protocol switches every browser over to it.</p>
 *
 * <p>{@link #robot} is the same check startup made, so "present" means one thing on both sides of
 * the switch: the file is there and {@code RobotConfig.load} accepts it. A malformed file is
 * absent.</p>
 */
final class DashboardSetup {

    /** Builds the real session. Called once {@link #robot} is present. */
    interface Starter {
        DashboardSession start() throws Exception;
    }

    // Fully qualified: this package has a RobotConfigStore of its own, the builder's directory-wide
    // one. This is the single-file existence check the simulator's startup asks.
    final org.ngicollective.ftcsim.sim.RobotConfigStore robot;
    final Starter starter;

    DashboardSetup(org.ngicollective.ftcsim.sim.RobotConfigStore robot, Starter starter) {
        this.robot = robot;
        this.starter = starter;
    }

    /** The configuration's name: the file name, without {@code .json}, the builder must save. */
    String name() {
        String file = robot.file().getFileName().toString();
        return file.endsWith(".json") ? file.substring(0, file.length() - ".json".length()) : file;
    }
}
