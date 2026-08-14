const { contract } = require("./blockchain");

async function testBlockchain() {
  try {
    const count = await contract.getTotalEvidenceCount();

    console.log("✅ Blockchain connection successful!");
    console.log("Total evidence:", count.toString());
  } catch (error) {
    console.error("❌ Blockchain connection failed!");
    console.error(error.message);
    process.exit(1);
  }
}

testBlockchain();

