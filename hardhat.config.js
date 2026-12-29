require("@nomicfoundation/hardhat-toolbox");

module.exports = {
  solidity: {
    version: "0.8.24",
    settings: {
      optimizer: {
        enabled: true,
        runs: 200,
      },
    },
  },
  networks: {
    hardhat: {
      mining: {
        auto: true,
        interval: 3000,
      },
    },
  },
  gasReporter: {
    enabled: process.env.REPORT_GAS === "true",
    noColors: true,
  },
};
