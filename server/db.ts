import mongoose from "mongoose";

// Local dev: mongodb://localhost:27017/buildbol (.env.local)
// Deploy (Vercel): Atlas SRV string MONGODB_URI mein daalna, code same rahega.
const uri = process.env.MONGODB_URI ?? "mongodb://localhost:27017/buildbol";

declare global {
  var mongooseConn: Promise<typeof mongoose> | undefined;
}

export function connectDB() {
  if (!global.mongooseConn) {
    global.mongooseConn = mongoose.connect(uri);
  }
  return global.mongooseConn;
}
