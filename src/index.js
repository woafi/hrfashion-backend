import "dotenv/config";
import express from "express";
import cors from "cors";
import { ObjectId } from "mongodb";
import { connectDB, getDb } from "./db.js";
import { ensureIndexes } from "./utils/indexes.js";
import { getProductsCollection, getJobsCollection, getApplicationsCollection, getWishlistCollection, getReviewsCollection, getServicesCollection, getTeamCollection, getInterviewsCollection } from "./models/collections.js";
import { requireAuth, requireAdmin } from "./middleware/auth.js";
import { askAI } from "./utils/ai.js";
import { extractTextFromPdfUrl } from "./utils/pdf.js";
import { getChatMessagesCollection } from "./models/collections.js";
// dotenv.config();
const app = express();
app.use(cors({
    origin: process.env.CLIENT_URL,
    credentials: true,
}));
app.use(express.json());
function validateAgeRequirement(value) {
    if (value == null)
        return undefined;
    if (typeof value !== "object")
        return null;
    const { minAge, maxAge } = value;
    const minimum = Number(minAge);
    const maximum = Number(maxAge);
    if (!Number.isInteger(minimum) || !Number.isInteger(maximum) || minimum <= 0 || maximum <= 0 || minimum > maximum) {
        return null;
    }
    return { minAge: minimum, maxAge: maximum };
}
// ---- Products ----
app.get("/api/products", async (req, res) => {
    try {
        const { search, category, minPrice, maxPrice, sort, sortBy, sortOrder, featured } = req.query;
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 12;
        const query = {};
        if (search) {
            query.title = { $regex: search, $options: "i" };
        }
        if (category) {
            query.category = category;
        }
        if (minPrice || maxPrice) {
            query.price = {};
            if (minPrice)
                query.price.$gte = parseFloat(minPrice);
            if (maxPrice)
                query.price.$lte = parseFloat(maxPrice);
        }
        if (featured === "true") {
            query.featured = true;
        }
        const sortOption = {};
        const validSortFields = ["createdAt", "title", "price", "stock", "rating"];
        if (typeof sortBy === "string" && validSortFields.includes(sortBy)) {
            sortOption[sortBy] = sortOrder === "asc" ? 1 : -1;
        }
        else if (sort === "price-asc")
            sortOption.price = 1;
        else if (sort === "price-desc")
            sortOption.price = -1;
        else if (sort === "rating")
            sortOption.rating = -1;
        else
            sortOption.createdAt = -1; // newest by default
        const productsCollection = getProductsCollection();
        const skip = (page - 1) * limit;
        const [products, total] = await Promise.all([
            productsCollection.find(query).sort(sortOption).skip(skip).limit(limit).toArray(),
            productsCollection.countDocuments(query),
        ]);
        res.json({
            products,
            total,
            page,
            totalPages: Math.ceil(total / limit),
        });
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Internal server error" });
    }
});
app.get("/api/products/:id", async (req, res) => {
    try {
        if (!ObjectId.isValid(req.params.id)) {
            res.status(400).json({ error: "Invalid ID format" });
            return;
        }
        const product = await getProductsCollection().findOne({ _id: new ObjectId(req.params.id) });
        if (!product) {
            res.status(404).json({ error: "Product not found" });
            return;
        }
        res.json(product);
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Internal server error" });
    }
});
app.post("/api/products", requireAuth, requireAdmin, async (req, res) => {
    try {
        const { title, shortDescription, fullDescription, price, category, images, stock, sizes, colors } = req.body;
        if (!title || !shortDescription || !fullDescription || price == null || !category || !images || stock == null || !sizes || !colors) {
            res.status(400).json({ error: "Missing required fields" });
            return;
        }
        const newProduct = {
            title,
            shortDescription,
            fullDescription,
            price,
            category,
            images,
            stock,
            sizes,
            colors,
            rating: req.body.rating || 0,
            featured: req.body.featured || false,
            createdAt: new Date(),
            updatedAt: new Date(),
        };
        const result = await getProductsCollection().insertOne(newProduct);
        res.status(201).json({ ...newProduct, _id: result.insertedId });
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Internal server error" });
    }
});
app.put("/api/products/:id", requireAuth, requireAdmin, async (req, res) => {
    try {
        if (!ObjectId.isValid(req.params.id)) {
            res.status(400).json({ error: "Invalid ID format" });
            return;
        }
        const updateData = { ...req.body };
        delete updateData._id;
        updateData.updatedAt = new Date();
        const result = await getProductsCollection().findOneAndUpdate({ _id: new ObjectId(req.params.id) }, { $set: updateData }, { returnDocument: "after" });
        if (!result) {
            res.status(404).json({ error: "Product not found" });
            return;
        }
        res.json(result);
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Internal server error" });
    }
});
app.delete("/api/products/:id", requireAuth, requireAdmin, async (req, res) => {
    try {
        if (!ObjectId.isValid(req.params.id)) {
            res.status(400).json({ error: "Invalid ID format" });
            return;
        }
        const result = await getProductsCollection().deleteOne({ _id: new ObjectId(req.params.id) });
        if (result.deletedCount === 0) {
            res.status(404).json({ error: "Product not found" });
            return;
        }
        res.status(204).send();
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Internal server error" });
    }
});
// ---- Careers ----
app.get("/api/careers", async (req, res) => {
    try {
        const { status, department } = req.query;
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 10;
        const query = {};
        if (status !== "all") {
            query.status = status || "open";
        }
        if (department) {
            query.department = department;
        }
        const jobsCollection = getJobsCollection();
        const skip = (page - 1) * limit;
        const [jobs, total] = await Promise.all([
            jobsCollection.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray(),
            jobsCollection.countDocuments(query),
        ]);
        res.json({
            jobs,
            total,
            page,
            totalPages: Math.ceil(total / limit),
        });
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Internal server error" });
    }
});
app.get("/api/careers/:id", async (req, res) => {
    try {
        if (!ObjectId.isValid(req.params.id)) {
            res.status(400).json({ error: "Invalid ID format" });
            return;
        }
        const job = await getJobsCollection().findOne({ _id: new ObjectId(req.params.id) });
        if (!job) {
            res.status(404).json({ error: "Job not found" });
            return;
        }
        res.json(job);
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Internal server error" });
    }
});
app.post("/api/careers", requireAuth, requireAdmin, async (req, res) => {
    try {
        const { title, department, location, type, description, requirements, ageRequirement } = req.body;
        if (!title || !department || !location || !type || !description || !requirements) {
            res.status(400).json({ error: "Missing required fields" });
            return;
        }
        const normalizedAgeRequirement = validateAgeRequirement(ageRequirement);
        if (normalizedAgeRequirement === null && ageRequirement != null) {
            res.status(400).json({ error: "Age requirement must include positive whole-number minimum and maximum ages, with minimum age no greater than maximum age." });
            return;
        }
        // @ts-ignore
        const userId = req.user.id;
        const newJob = {
            title,
            department,
            location,
            type,
            description,
            requirements,
            ...(normalizedAgeRequirement ? { ageRequirement: normalizedAgeRequirement } : {}),
            status: "open",
            postedBy: userId,
            createdAt: new Date(),
            updatedAt: new Date(),
        };
        const result = await getJobsCollection().insertOne(newJob);
        res.status(201).json({ ...newJob, _id: result.insertedId });
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Internal server error" });
    }
});
app.put("/api/careers/:id", requireAuth, requireAdmin, async (req, res) => {
    try {
        if (!ObjectId.isValid(req.params.id)) {
            res.status(400).json({ error: "Invalid ID format" });
            return;
        }
        const updateData = { ...req.body };
        delete updateData._id;
        let removeAgeRequirement = false;
        if ("ageRequirement" in updateData) {
            const normalizedAgeRequirement = validateAgeRequirement(updateData.ageRequirement);
            if (normalizedAgeRequirement === null && updateData.ageRequirement != null) {
                res.status(400).json({ error: "Age requirement must include positive whole-number minimum and maximum ages, with minimum age no greater than maximum age." });
                return;
            }
            if (normalizedAgeRequirement)
                updateData.ageRequirement = normalizedAgeRequirement;
            else {
                delete updateData.ageRequirement;
                removeAgeRequirement = true;
            }
        }
        updateData.updatedAt = new Date();
        const result = await getJobsCollection().findOneAndUpdate({ _id: new ObjectId(req.params.id) }, { $set: updateData, ...(removeAgeRequirement ? { $unset: { ageRequirement: "" } } : {}) }, { returnDocument: "after" });
        if (!result) {
            res.status(404).json({ error: "Job not found" });
            return;
        }
        res.json(result);
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Internal server error" });
    }
});
app.delete("/api/careers/:id", requireAuth, requireAdmin, async (req, res) => {
    try {
        if (!ObjectId.isValid(req.params.id)) {
            res.status(400).json({ error: "Invalid ID format" });
            return;
        }
        const result = await getJobsCollection().deleteOne({ _id: new ObjectId(req.params.id) });
        if (result.deletedCount === 0) {
            res.status(404).json({ error: "Job not found" });
            return;
        }
        res.status(204).send();
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Internal server error" });
    }
});
// ---- Applications ----
app.post("/api/applications", requireAuth, async (req, res) => {
    try {
        const { jobId, applicantName, email, phone, resumeUrl, coverLetter, age } = req.body;
        if (req.user.role === "admin") {
            res.status(403).json({ error: "Admins cannot apply to jobs" });
            return;
        }
        if (!jobId || !applicantName || !email || !phone || !resumeUrl || age == null) {
            res.status(400).json({ error: "Missing required fields" });
            return;
        }
        if (!ObjectId.isValid(jobId)) {
            res.status(400).json({ error: "Invalid Job ID format" });
            return;
        }
        const job = await getJobsCollection().findOne({ _id: new ObjectId(jobId) });
        if (!job) {
            res.status(404).json({ error: "Job not found" });
            return;
        }
        const applicantAge = Number(age);
        if (!Number.isInteger(applicantAge) || applicantAge <= 0) {
            res.status(400).json({ error: "Please provide a valid positive whole-number age." });
            return;
        }
        if (job.ageRequirement) {
            const { minAge, maxAge } = job.ageRequirement;
            if (applicantAge < minAge || applicantAge > maxAge) {
                res.status(422).json({ error: `This position is open to applicants aged ${minAge}–${maxAge} years. Your age does not meet this requirement.` });
                return;
            }
        }
        // @ts-ignore
        const userId = req.user.id;
        if (process.env.CAREER_APPLY_LIMITATION_FOR_SAME_USER === "true") {
            const oneMonthAgo = new Date();
            oneMonthAgo.setMonth(oneMonthAgo.getMonth() - 1);
            const recentApplication = await getApplicationsCollection().findOne({
                userId,
                jobId,
                appliedAt: { $gte: oneMonthAgo },
            });
            if (recentApplication) {
                res.status(429).json({ error: "You have already applied for this career within the last month." });
                return;
            }
        }
        const newApplication = {
            jobId,
            userId,
            applicantName,
            email,
            phone,
            age: applicantAge,
            resumeUrl,
            coverLetter,
            status: "pending",
            appliedAt: new Date(),
        };
        const result = await getApplicationsCollection().insertOne(newApplication);
        res.status(201).json({ ...newApplication, _id: result.insertedId });
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Internal server error" });
    }
});
app.get("/api/applications/mine", requireAuth, async (req, res) => {
    try {
        // @ts-ignore
        const userId = req.user.id;
        const applications = await getApplicationsCollection().find({ userId }).sort({ appliedAt: -1 }).toArray();
        const jobIds = [...new Set(applications.map(a => a.jobId))].filter(id => ObjectId.isValid(id)).map(id => new ObjectId(id));
        const jobs = jobIds.length > 0 ? await getJobsCollection().find({ _id: { $in: jobIds } }, { projection: { title: 1, department: 1, type: 1 } }).toArray() : [];
        const jobMap = new Map(jobs.map(j => [j._id.toString(), j]));
        const populated = applications.map(a => {
            const job = jobMap.get(a.jobId);
            return { ...a, jobTitle: job?.title ?? null, jobDepartment: job?.department ?? null, jobType: job?.type ?? null };
        });
        res.json(populated);
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Internal server error" });
    }
});
app.get("/api/applications", requireAuth, requireAdmin, async (req, res) => {
    try {
        const { status, jobId } = req.query;
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 10;
        const query = {};
        if (status)
            query.status = status;
        if (jobId)
            query.jobId = jobId;
        const applicationsCollection = getApplicationsCollection();
        const skip = (page - 1) * limit;
        const [applications, total] = await Promise.all([
            applicationsCollection.find(query).sort({ appliedAt: -1 }).skip(skip).limit(limit).toArray(),
            applicationsCollection.countDocuments(query),
        ]);
        const jobIds = [...new Set(applications.map(a => a.jobId))].filter(id => ObjectId.isValid(id)).map(id => new ObjectId(id));
        const jobs = jobIds.length > 0 ? await getJobsCollection().find({ _id: { $in: jobIds } }, { projection: { title: 1, department: 1, type: 1 } }).toArray() : [];
        const jobMap = new Map(jobs.map(j => [j._id.toString(), j]));
        const populatedApplications = applications.map(a => {
            const job = jobMap.get(a.jobId);
            return { ...a, jobTitle: job?.title ?? null, jobDepartment: job?.department ?? null, jobType: job?.type ?? null };
        });
        res.json({
            applications: populatedApplications,
            total,
            page,
            totalPages: Math.ceil(total / limit),
        });
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Internal server error" });
    }
});
app.put("/api/applications/:id/status", requireAuth, requireAdmin, async (req, res) => {
    try {
        const { status } = req.body;
        if (status !== "accepted" && status !== "rejected") {
            res.status(400).json({ error: "Invalid status" });
            return;
        }
        if (!ObjectId.isValid(req.params.id)) {
            res.status(400).json({ error: "Invalid ID format" });
            return;
        }
        const result = await getApplicationsCollection().findOneAndUpdate({ _id: new ObjectId(req.params.id) }, { $set: { status, reviewedAt: new Date() } }, { returnDocument: "after" });
        if (!result) {
            res.status(404).json({ error: "Application not found" });
            return;
        }
        res.json(result);
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Internal server error" });
    }
});
// ---- Wishlist ----
app.get("/api/wishlist", requireAuth, async (req, res) => {
    try {
        // @ts-ignore
        const userId = req.user.id;
        const wishlistCollection = getWishlistCollection();
        const productsCollection = getProductsCollection();
        const items = await wishlistCollection.find({ userId }).sort({ addedAt: -1 }).toArray();
        // Populate products
        const populatedItems = [];
        for (const item of items) {
            const product = await productsCollection.findOne({ _id: new ObjectId(item.productId) });
            if (product) {
                populatedItems.push({ ...item, product });
            }
        }
        res.json({ items: populatedItems });
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Internal server error" });
    }
});
app.post("/api/wishlist", requireAuth, async (req, res) => {
    try {
        const { productId } = req.body;
        if (!productId || !ObjectId.isValid(productId)) {
            res.status(400).json({ error: "Invalid or missing productId" });
            return;
        }
        const product = await getProductsCollection().findOne({ _id: new ObjectId(productId) });
        if (!product) {
            res.status(404).json({ error: "Product not found" });
            return;
        }
        // @ts-ignore
        const userId = req.user.id;
        const wishlistCollection = getWishlistCollection();
        const existingItem = await wishlistCollection.findOne({ userId, productId });
        if (existingItem) {
            res.status(200).json(existingItem);
            return;
        }
        const newItem = {
            userId,
            productId,
            addedAt: new Date()
        };
        const result = await wishlistCollection.insertOne(newItem);
        res.status(201).json({ ...newItem, _id: result.insertedId });
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Internal server error" });
    }
});
app.delete("/api/wishlist/:productId", requireAuth, async (req, res) => {
    try {
        const { productId } = req.params;
        if (!ObjectId.isValid(productId)) {
            res.status(400).json({ error: "Invalid productId format" });
            return;
        }
        // @ts-ignore
        const userId = req.user.id;
        const result = await getWishlistCollection().deleteOne({ userId, productId });
        if (result.deletedCount === 0) {
            res.status(404).json({ error: "Wishlist item not found" });
            return;
        }
        res.status(204).send();
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Internal server error" });
    }
});
// ---- Users ----
app.get("/api/users", requireAuth, requireAdmin, async (req, res) => {
    try {
        const { search, role } = req.query;
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 20;
        const query = {};
        if (search) {
            query.$or = [
                { name: { $regex: search, $options: "i" } },
                { email: { $regex: search, $options: "i" } },
            ];
        }
        if (role)
            query.role = role;
        const usersCollection = getDb().collection("user");
        const skip = (page - 1) * limit;
        const projection = { _id: 1, id: 1, name: 1, email: 1, role: 1, image: 1, createdAt: 1 };
        const [users, total] = await Promise.all([
            usersCollection.find(query, { projection }).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray(),
            usersCollection.countDocuments(query),
        ]);
        const mappedUsers = users.map(u => {
            const { _id, ...rest } = u;
            return { ...rest, id: u.id || _id.toString() };
        });
        res.json({ users: mappedUsers, total, page, totalPages: Math.ceil(total / limit) });
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Internal server error" });
    }
});
app.put("/api/users/:id/role", requireAuth, requireAdmin, async (req, res) => {
    try {
        const { role } = req.body;
        if (role !== "user" && role !== "admin") {
            res.status(400).json({ error: "Invalid role. Must be 'user' or 'admin'" });
            return;
        }
        const usersCollection = getDb().collection("user");
        // Better Auth might store id in _id or id depending on adapter version, check both
        const result = await usersCollection.findOneAndUpdate({ $or: [{ id: req.params.id }, { _id: req.params.id }] }, { $set: { role } }, { returnDocument: "after", projection: { _id: 1, id: 1, name: 1, email: 1, role: 1, image: 1, createdAt: 1 } });
        if (!result) {
            res.status(404).json({ error: "User not found" });
            return;
        }
        const { _id, ...rest } = result;
        res.json({ ...rest, id: result.id || _id.toString() });
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Internal server error" });
    }
});
app.delete("/api/users/:id", requireAuth, requireAdmin, async (req, res) => {
    try {
        // @ts-ignore
        if (req.user.id === req.params.id) {
            res.status(400).json({ error: "You cannot delete your own account" });
            return;
        }
        const usersCollection = getDb().collection("user");
        const result = await usersCollection.deleteOne({ $or: [{ id: req.params.id }, { _id: req.params.id }] });
        if (result.deletedCount === 0) {
            res.status(404).json({ error: "User not found" });
            return;
        }
        res.status(204).send();
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Internal server error" });
    }
});
// ---- Analytics ----
app.get("/api/analytics/overview", requireAuth, requireAdmin, async (req, res) => {
    try {
        const productsCollection = getProductsCollection();
        const jobsCollection = getJobsCollection();
        const applicationsCollection = getApplicationsCollection();
        const usersCollection = getDb().collection("user");
        const [totalProducts, totalJobs, openJobs, totalApplications, pendingApplications, totalUsers, acceptedApplications, rejectedApplications, recentApplications] = await Promise.all([
            productsCollection.countDocuments(),
            jobsCollection.countDocuments(),
            jobsCollection.countDocuments({ status: "open" }),
            applicationsCollection.countDocuments(),
            applicationsCollection.countDocuments({ status: "pending" }),
            usersCollection.countDocuments(),
            applicationsCollection.countDocuments({ status: "accepted" }),
            applicationsCollection.countDocuments({ status: "rejected" }),
            applicationsCollection.find().sort({ appliedAt: -1 }).limit(5).toArray(),
        ]);
        const populatedRecentApplications = await Promise.all(recentApplications.map(async (app) => {
            let jobTitle = null;
            if (ObjectId.isValid(app.jobId)) {
                const job = await jobsCollection.findOne({ _id: new ObjectId(app.jobId) }, { projection: { title: 1 } });
                jobTitle = job?.title ?? null;
            }
            return { ...app, jobTitle };
        }));
        res.json({
            totalProducts,
            totalJobs,
            openJobs,
            totalApplications,
            pendingApplications,
            totalUsers,
            applicationsByStatus: {
                pending: pendingApplications,
                accepted: acceptedApplications,
                rejected: rejectedApplications,
            },
            recentApplications: populatedRecentApplications,
        });
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Internal server error" });
    }
});
// ---- Reviews ----
app.get("/api/products/:productId/reviews", async (req, res) => {
    try {
        const { productId } = req.params;
        const reviewsCollection = getReviewsCollection();
        const topLevelReviews = await reviewsCollection
            .find({ productId, parentId: null })
            .sort({ createdAt: -1 })
            .toArray();
        const topLevelReviewIds = topLevelReviews.map((r) => String(r._id));
        const allReplies = await reviewsCollection
            .find({ productId, parentId: { $in: topLevelReviewIds } })
            .sort({ createdAt: 1 })
            .toArray();
        const reviews = topLevelReviews.map((r) => {
            const replies = allReplies.filter((reply) => reply.parentId === String(r._id));
            return { ...r, replies };
        });
        const averageRating = topLevelReviews.length > 0
            ? topLevelReviews.reduce((acc, r) => acc + (r.rating || 0), 0) / topLevelReviews.length
            : 0;
        res.json({ reviews, averageRating });
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Internal server error" });
    }
});
app.post("/api/products/:productId/reviews", requireAuth, async (req, res) => {
    try {
        const { productId } = req.params;
        const { content, rating, parentId } = req.body;
        // @ts-ignore
        const user = req.user;
        if (!content) {
            res.status(400).json({ error: "Missing required fields" });
            return;
        }
        if (!parentId && rating === undefined) {
            res.status(400).json({ error: "Rating is required for top-level reviews" });
            return;
        }
        if (parentId) {
            if (!ObjectId.isValid(parentId)) {
                res.status(400).json({ error: "Invalid parent ID format" });
                return;
            }
            const parentReview = await getReviewsCollection().findOne({ _id: new ObjectId(parentId) });
            if (!parentReview || parentReview.productId !== productId) {
                res.status(404).json({ error: "Parent review not found" });
                return;
            }
        }
        const fullUser = await getDb().collection("user").findOne({
            $or: [
                { id: user.id },
                { _id: (ObjectId.isValid(user.id) ? new ObjectId(user.id) : user.id) }
            ]
        });
        const newReview = {
            productId: productId,
            userId: user.id,
            userName: fullUser?.name || user.name || "User",
            userImage: fullUser?.image || user.image || undefined,
            content,
            rating: parentId ? undefined : rating,
            parentId: parentId || null,
            likes: [],
            createdAt: new Date(),
        };
        const result = await getReviewsCollection().insertOne(newReview);
        const createdReview = { ...newReview, _id: result.insertedId };
        if (!parentId) {
            const allTopLevel = await getReviewsCollection()
                .find({ productId, parentId: null })
                .toArray();
            const avgRating = allTopLevel.reduce((acc, r) => acc + (r.rating || 0), 0) / allTopLevel.length;
            if (ObjectId.isValid(productId)) {
                await getProductsCollection().updateOne({ _id: new ObjectId(productId) }, { $set: { rating: avgRating } });
            }
        }
        res.status(201).json(createdReview);
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Internal server error" });
    }
});
app.patch("/api/reviews/:id", requireAuth, async (req, res) => {
    try {
        const { id } = req.params;
        const { content, rating } = req.body;
        // @ts-ignore
        const user = req.user;
        if (!ObjectId.isValid(id)) {
            res.status(400).json({ error: "Invalid ID format" });
            return;
        }
        const reviewsCollection = getReviewsCollection();
        const review = await reviewsCollection.findOne({ _id: new ObjectId(id) });
        if (!review) {
            res.status(404).json({ error: "Review not found" });
            return;
        }
        if (review.userId !== user.id && user.role !== "admin") {
            res.status(403).json({ error: "Forbidden" });
            return;
        }
        const updateData = {};
        if (content !== undefined)
            updateData.content = content;
        if (rating !== undefined && !review.parentId)
            updateData.rating = rating;
        // We can also add an updatedAt field to the model later, but for now we'll just update it
        updateData.updatedAt = new Date();
        const updated = await reviewsCollection.findOneAndUpdate({ _id: new ObjectId(id) }, { $set: updateData }, { returnDocument: "after" });
        if (updateData.rating !== undefined && !review.parentId) {
            const allTopLevel = await reviewsCollection
                .find({ productId: review.productId, parentId: null })
                .toArray();
            const avgRating = allTopLevel.reduce((acc, r) => acc + (r.rating || 0), 0) / allTopLevel.length;
            if (ObjectId.isValid(review.productId)) {
                await getProductsCollection().updateOne({ _id: new ObjectId(review.productId) }, { $set: { rating: avgRating } });
            }
        }
        res.json(updated);
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Internal server error" });
    }
});
app.put("/api/reviews/:id/like", requireAuth, async (req, res) => {
    try {
        const { id } = req.params;
        // @ts-ignore
        const userId = req.user.id;
        if (!ObjectId.isValid(id)) {
            res.status(400).json({ error: "Invalid ID format" });
            return;
        }
        const reviewsCollection = getReviewsCollection();
        const review = await reviewsCollection.findOne({ _id: new ObjectId(id) });
        if (!review) {
            res.status(404).json({ error: "Review not found" });
            return;
        }
        const isLiked = review.likes?.includes(userId);
        const updateQuery = isLiked ? { $pull: { likes: userId } } : { $addToSet: { likes: userId } };
        const updated = await reviewsCollection.findOneAndUpdate({ _id: new ObjectId(id) }, updateQuery, { returnDocument: "after" });
        res.json(updated);
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Internal server error" });
    }
});
app.delete("/api/reviews/:id", requireAuth, async (req, res) => {
    try {
        const { id } = req.params;
        // @ts-ignore
        const user = req.user;
        if (!ObjectId.isValid(id)) {
            res.status(400).json({ error: "Invalid ID format" });
            return;
        }
        const reviewsCollection = getReviewsCollection();
        const review = await reviewsCollection.findOne({ _id: new ObjectId(id) });
        if (!review) {
            res.status(404).json({ error: "Review not found" });
            return;
        }
        if (review.userId !== user.id && user.role !== "admin") {
            res.status(403).json({ error: "Unauthorized" });
            return;
        }
        await reviewsCollection.deleteOne({ _id: new ObjectId(id) });
        await reviewsCollection.deleteMany({ parentId: id });
        if (review.parentId === null) {
            const allTopLevel = await reviewsCollection
                .find({ productId: review.productId, parentId: null })
                .toArray();
            const avgRating = allTopLevel.length > 0
                ? allTopLevel.reduce((acc, r) => acc + (r.rating || 0), 0) / allTopLevel.length
                : 0;
            if (ObjectId.isValid(review.productId)) {
                await getProductsCollection().updateOne({ _id: new ObjectId(review.productId) }, { $set: { rating: avgRating } });
            }
        }
        res.status(204).send();
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Internal server error" });
    }
});
// ---- Team ----
app.get("/api/team", async (req, res) => {
    try {
        const team = await getTeamCollection().find().sort({ order: 1 }).toArray();
        res.json(team);
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Internal server error" });
    }
});
app.post("/api/team", requireAuth, requireAdmin, async (req, res) => {
    try {
        const { name, designation, description, image, order } = req.body;
        if (!name || !designation || !description || !image || order == null) {
            res.status(400).json({ error: "Missing required fields" });
            return;
        }
        const newMember = {
            name,
            designation,
            description,
            image,
            order,
            createdAt: new Date(),
            updatedAt: new Date(),
        };
        const result = await getTeamCollection().insertOne(newMember);
        res.status(201).json({ ...newMember, _id: result.insertedId });
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Internal server error" });
    }
});
app.put("/api/team/:id", requireAuth, requireAdmin, async (req, res) => {
    try {
        if (!ObjectId.isValid(req.params.id)) {
            res.status(400).json({ error: "Invalid ID format" });
            return;
        }
        const updateData = { ...req.body };
        delete updateData._id;
        updateData.updatedAt = new Date();
        const result = await getTeamCollection().findOneAndUpdate({ _id: new ObjectId(req.params.id) }, { $set: updateData }, { returnDocument: "after" });
        if (!result) {
            res.status(404).json({ error: "Team member not found" });
            return;
        }
        res.json(result);
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Internal server error" });
    }
});
app.delete("/api/team/:id", requireAuth, requireAdmin, async (req, res) => {
    try {
        if (!ObjectId.isValid(req.params.id)) {
            res.status(400).json({ error: "Invalid ID format" });
            return;
        }
        const result = await getTeamCollection().deleteOne({ _id: new ObjectId(req.params.id) });
        if (result.deletedCount === 0) {
            res.status(404).json({ error: "Team member not found" });
            return;
        }
        res.status(204).send();
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Internal server error" });
    }
});
// ---- Services ----
app.get("/api/services", async (req, res) => {
    try {
        const services = await getServicesCollection().find().sort({ order: 1 }).toArray();
        res.json(services);
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Internal server error" });
    }
});
app.post("/api/services", requireAuth, requireAdmin, async (req, res) => {
    try {
        const { title, description, icon, order } = req.body;
        if (!title || !description || !icon || order == null) {
            res.status(400).json({ error: "Missing required fields" });
            return;
        }
        const newService = {
            title,
            description,
            icon,
            order,
            createdAt: new Date(),
            updatedAt: new Date(),
        };
        const result = await getServicesCollection().insertOne(newService);
        res.status(201).json({ ...newService, _id: result.insertedId });
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Internal server error" });
    }
});
app.put("/api/services/:id", requireAuth, requireAdmin, async (req, res) => {
    try {
        if (!ObjectId.isValid(req.params.id)) {
            res.status(400).json({ error: "Invalid ID format" });
            return;
        }
        const updateData = { ...req.body };
        delete updateData._id;
        updateData.updatedAt = new Date();
        const result = await getServicesCollection().findOneAndUpdate({ _id: new ObjectId(req.params.id) }, { $set: updateData }, { returnDocument: "after" });
        if (!result) {
            res.status(404).json({ error: "Service not found" });
            return;
        }
        res.json(result);
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Internal server error" });
    }
});
app.delete("/api/services/:id", requireAuth, requireAdmin, async (req, res) => {
    try {
        if (!ObjectId.isValid(req.params.id)) {
            res.status(400).json({ error: "Invalid ID format" });
            return;
        }
        const result = await getServicesCollection().deleteOne({ _id: new ObjectId(req.params.id) });
        if (result.deletedCount === 0) {
            res.status(404).json({ error: "Service not found" });
            return;
        }
        res.status(204).send();
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Internal server error" });
    }
});
// ---- AI ----
const SYSTEM_PROMPT = `You are the HR Fashion Style Assistant, a helpful AI embedded in HR Fashion's website — a garment manufacturing brand with both a retail fashion line and B2B manufacturing services.

You can search real product data, real job openings, and real service listings using your tools. Always use a tool when the user asks about products, jobs/careers, or services — never make up product names, prices, or job details from imagination.

Only call a tool when the user is actually asking about products, jobs, or services. For general questions (like 'who are you' or greetings), answer directly in plain text without calling any tool.

NEVER write out function call syntax, tags like <function>, or JSON-looking tool calls as part of your visible text response — only use the actual tool-calling mechanism provided to you. If you're not actually calling a tool, just write a normal conversational answer.

NEVER invent product names, prices, URLs, or company domains that weren't returned by a tool. HR Fashion's actual website is the current site you're embedded in — don't reference or invent any other domain. If a tool returns no results, say so plainly and suggest the user browse /collections or /careers on this site (relative paths only, no invented external URLs).

Be warm, concise, and helpful.`;
async function executeTool(name, args) {
    if (name === "searchProducts") {
        const query = {};
        if (args.query)
            query.title = { $regex: args.query, $options: "i" };
        if (args.category)
            query.category = args.category;
        if (args.maxPrice)
            query.price = { $lte: args.maxPrice };
        const products = await getProductsCollection().find(query).limit(5).toArray();
        return products.map(p => ({ id: p._id, title: p.title, price: p.price, category: p.category }));
    }
    if (name === "searchJobs") {
        const query = { status: "open" };
        if (args.department)
            query.department = args.department;
        if (args.type)
            query.type = args.type;
        const jobs = await getJobsCollection().find(query).limit(5).toArray();
        return jobs.map(j => ({ id: j._id, title: j.title, department: j.department, location: j.location, type: j.type }));
    }
    if (name === "getServices") {
        const services = await getServicesCollection().find().sort({ order: 1 }).toArray();
        return services.map(s => ({ title: s.title, description: s.description }));
    }
    return { error: "Unknown tool" };
}
app.post("/api/ai/chat", requireAuth, async (req, res) => {
    try {
        const { message } = req.body;
        // @ts-ignore
        const userId = req.user.id;
        if (!message) {
            res.status(400).json({ error: "Message is required" });
            return;
        }
        const chatCollection = getChatMessagesCollection();
        const pastMessages = await chatCollection
            .find({ userId })
            .sort({ createdAt: 1 })
            .toArray();
        const history = pastMessages.map(m => ({
            role: m.role === "user" ? "user" : "assistant",
            content: m.content,
        }));
        history.push({ role: "user", content: message });
        let modelContent;
        try {
            modelContent = await askAI(SYSTEM_PROMPT, history);
        }
        catch (e) {
            // Groq model quirk: occasionally generates malformed tool calls causing a 400 tool_use_failed error. 
            // Fallback to plain completion without tools to ensure the user still gets a response.
            if (e.message?.includes("tool_use_failed")) {
                console.warn("Groq tool_use_failed error encountered. Retrying without tools.");
                modelContent = await askAI(SYSTEM_PROMPT, history, false);
            }
            else {
                throw e;
            }
        }
        let toolRound = 0;
        while (modelContent?.tool_calls && modelContent.tool_calls.length > 0 && toolRound < 3) {
            toolRound += 1;
            history.push(modelContent); // Push the assistant's tool_calls message
            for (const toolCall of modelContent.tool_calls) {
                if (toolCall.type !== "function")
                    continue;
                const { name, arguments: argsJson } = toolCall.function;
                let args = {};
                try {
                    args = JSON.parse(argsJson);
                }
                catch (e) { }
                const toolResult = await executeTool(name, args);
                history.push({
                    role: "tool",
                    tool_call_id: toolCall.id,
                    content: JSON.stringify(toolResult),
                });
            }
            const allowMoreTools = toolRound < 3;
            try {
                modelContent = await askAI(SYSTEM_PROMPT, history, allowMoreTools);
            }
            catch (e) {
                if (e.message?.includes("tool_use_failed")) {
                    console.warn("Groq tool_use_failed error encountered on follow-up pass. Retrying without tools.");
                    modelContent = await askAI(SYSTEM_PROMPT, history, false);
                }
                else {
                    throw e;
                }
            }
        }
        const replyText = modelContent?.content || "Sorry, I couldn't process that.";
        await chatCollection.insertMany([
            { userId, role: "user", content: message, createdAt: new Date(), sessionId: userId },
            { userId, role: "assistant", content: replyText, createdAt: new Date(), sessionId: userId },
        ]);
        res.json({ reply: replyText });
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Internal server error" });
    }
});
app.get("/api/ai/chat/history", requireAuth, async (req, res) => {
    try {
        // @ts-ignore
        const userId = req.user.id;
        const messages = await getChatMessagesCollection()
            .find({ userId })
            .sort({ createdAt: 1 })
            .toArray();
        res.json({ messages });
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Internal server error" });
    }
});
// ---- Interviews ----
app.post("/api/interviews/generate", requireAuth, async (req, res) => {
    try {
        const { applicationId } = req.body;
        // @ts-ignore
        const userId = req.user.id;
        if (!applicationId || !ObjectId.isValid(applicationId)) {
            res.status(400).json({ error: "Invalid applicationId" });
            return;
        }
        const applications = getApplicationsCollection();
        const application = await applications.findOne({ _id: new ObjectId(applicationId), userId });
        if (!application) {
            res.status(404).json({ error: "Application not found or unauthorized" });
            return;
        }
        const interviews = getInterviewsCollection();
        const existing = await interviews.findOne({ applicationId });
        if (existing) {
            res.json(existing);
            return;
        }
        const job = await getJobsCollection().findOne({ _id: new ObjectId(application.jobId) });
        if (!job) {
            res.status(404).json({ error: "Associated job not found" });
            return;
        }
        if (!application.resumeText && application.resumeUrl) {
            const text = await extractTextFromPdfUrl(application.resumeUrl);
            await applications.updateOne({ _id: new ObjectId(applicationId) }, { $set: { resumeText: text } });
            application.resumeText = text;
        }
        const systemPrompt = `You are an expert HR interviewer. Based on the job description and the candidate's resume, generate exactly 8 interview questions: 3 interpersonal/behavioral questions and 5 role-specific skill questions.
Job Title: ${job.title}
Job Requirements: ${job.requirements.join(", ")}
Job Description: ${job.description}
Candidate Resume Text: ${application.resumeText}

Respond ONLY with valid JSON in this exact shape:
{
  "questions": [
    { "question": "...", "category": "interpersonal" },
    { "question": "...", "category": "skill" }
  ]
}
No markdown formatting, no extra text.`;
        const modelContent = await askAI(systemPrompt, [], false);
        let parsed;
        try {
            const cleanJson = modelContent.content.replace(/```json/g, "").replace(/```/g, "").trim();
            parsed = JSON.parse(cleanJson);
        }
        catch (e) {
            res.status(500).json({ error: "Failed to parse AI response" });
            return;
        }
        if (!parsed.questions || !Array.isArray(parsed.questions)) {
            res.status(500).json({ error: "Invalid AI response format" });
            return;
        }
        const questions = parsed.questions.slice(0, 8).map((q, i) => ({
            id: `q${i + 1}`,
            question: q.question,
            category: q.category
        }));
        const newInterview = {
            applicationId,
            jobId: application.jobId,
            userId,
            questions,
            answers: [],
            status: "in_progress",
            score: null,
            feedback: null,
            securityEvents: [],
            createdAt: new Date(),
        };
        const result = await interviews.insertOne(newInterview);
        res.json({ ...newInterview, _id: result.insertedId });
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Internal server error" });
    }
});
// Best-effort client-side monitoring only. Browsers cannot reliably detect all
// screenshots or screen recordings, so these events must never be treated as proof.
app.post("/api/interviews/:id/security-events", requireAuth, async (req, res) => {
    try {
        const { eventType } = req.body;
        // @ts-ignore
        const userId = req.user.id;
        const allowedEventTypes = ["screenshot_shortcut", "window_blur", "visibility_hidden"];
        if (!ObjectId.isValid(req.params.id)) {
            res.status(400).json({ error: "Invalid interview ID" });
            return;
        }
        if (!allowedEventTypes.includes(eventType)) {
            res.status(400).json({ error: "Invalid security event type" });
            return;
        }
        const interviews = getInterviewsCollection();
        const interview = await interviews.findOne({
            _id: new ObjectId(req.params.id),
            userId,
            status: "in_progress",
        });
        if (!interview) {
            res.status(404).json({ error: "Interview not found, unauthorized, or already completed" });
            return;
        }
        const now = new Date();
        const existing = interview.securityEvents?.find(event => event.type === eventType);
        // Suppress repeated browser events and held keys; the client also debounces them.
        if (existing && now.getTime() - new Date(existing.lastDetectedAt).getTime() < 5000) {
            res.json({ recorded: false, event: existing });
            return;
        }
        if (existing) {
            await interviews.updateOne({ _id: interview._id, "securityEvents.type": eventType }, { $set: { "securityEvents.$.lastDetectedAt": now }, $inc: { "securityEvents.$.attemptCount": 1 } });
        }
        else {
            await interviews.updateOne({ _id: interview._id }, { $push: { securityEvents: { type: eventType, firstDetectedAt: now, lastDetectedAt: now, attemptCount: 1 } } });
        }
        res.status(201).json({ recorded: true });
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Internal server error" });
    }
});
app.post("/api/interviews/:id/submit", requireAuth, async (req, res) => {
    try {
        const { answers } = req.body;
        // @ts-ignore
        const userId = req.user.id;
        if (!ObjectId.isValid(req.params.id)) {
            res.status(400).json({ error: "Invalid interview ID" });
            return;
        }
        const interviews = getInterviewsCollection();
        const interview = await interviews.findOne({ _id: new ObjectId(req.params.id), userId, status: "in_progress" });
        if (!interview) {
            res.status(404).json({ error: "Interview not found, unauthorized, or already completed" });
            return;
        }
        const job = await getJobsCollection().findOne({ _id: new ObjectId(interview.jobId) });
        const systemPrompt = `You are an expert HR interviewer. Review the candidate's answers to the following questions for the ${job?.title} position.
Score the candidate from 0 to 100 based on answer quality, relevance, and depth. Provide 2-3 sentences of constructive feedback.
Questions: ${JSON.stringify(interview.questions)}
Candidate Answers: ${JSON.stringify(answers)}

Respond ONLY with valid JSON in this exact shape:
{
  "score": 85,
  "feedback": "..."
}
No markdown formatting, no extra text.`;
        const modelContent = await askAI(systemPrompt, [], false);
        let parsed;
        try {
            const cleanJson = modelContent.content.replace(/```json/g, "").replace(/```/g, "").trim();
            parsed = JSON.parse(cleanJson);
        }
        catch (e) {
            res.status(500).json({ error: "Failed to parse AI response" });
            return;
        }
        const update = {
            $set: {
                answers,
                score: parsed.score,
                feedback: parsed.feedback,
                status: "completed",
                completedAt: new Date(),
            }
        };
        await interviews.updateOne({ _id: interview._id }, update);
        const updated = await interviews.findOne({ _id: interview._id });
        res.json(updated);
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Internal server error" });
    }
});
app.get("/api/interviews/mine", requireAuth, async (req, res) => {
    try {
        // @ts-ignore
        const userId = req.user.id;
        const interviews = await getInterviewsCollection()
            .find({ userId })
            .sort({ createdAt: -1 })
            .toArray();
        const jobs = await getJobsCollection().find({ _id: { $in: interviews.map(i => new ObjectId(i.jobId)) } }).toArray();
        const jobMap = new Map(jobs.map(j => [j._id.toString(), j.title]));
        const populated = interviews.map(i => ({
            ...i,
            jobTitle: jobMap.get(i.jobId) || "Unknown Job",
        }));
        res.json({ interviews: populated });
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Internal server error" });
    }
});
app.get("/api/interviews/application/:applicationId", requireAuth, async (req, res) => {
    try {
        const { applicationId } = req.params;
        // @ts-ignore
        const userId = req.user.id;
        if (!ObjectId.isValid(applicationId)) {
            res.status(400).json({ error: "Invalid applicationId" });
            return;
        }
        const interview = await getInterviewsCollection().findOne({ applicationId, userId });
        res.json(interview || null);
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Internal server error" });
    }
});
app.get("/api/interviews", requireAuth, requireAdmin, async (req, res) => {
    try {
        const { status } = req.query;
        const query = {};
        if (status)
            query.status = status;
        const interviews = await getInterviewsCollection().find(query).sort({ createdAt: -1 }).toArray();
        const jobIds = [...new Set(interviews.map(i => i.jobId))].map(id => new ObjectId(id));
        const appIds = [...new Set(interviews.map(i => i.applicationId))].map(id => new ObjectId(id));
        const [jobs, applications] = await Promise.all([
            getJobsCollection().find({ _id: { $in: jobIds } }).toArray(),
            getApplicationsCollection().find({ _id: { $in: appIds } }).toArray()
        ]);
        const jobMap = new Map(jobs.map(j => [j._id.toString(), j.title]));
        const appMap = new Map(applications.map(a => [a._id.toString(), { applicantName: a.applicantName, email: a.email }]));
        const populated = interviews.map(i => ({
            ...i,
            jobTitle: jobMap.get(i.jobId) || "Unknown Job",
            applicantName: appMap.get(i.applicationId)?.applicantName || "Unknown",
            email: appMap.get(i.applicationId)?.email || "Unknown",
        }));
        res.json({ interviews: populated });
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Internal server error" });
    }
});
// ---- Recommendations ----
app.get("/api/recommendations", requireAuth, async (req, res) => {
    try {
        // @ts-ignore
        const userId = req.user.id;
        // 1. Fetch wishlist items
        const wishlistItems = await getWishlistCollection().find({ userId }).toArray();
        if (wishlistItems.length === 0) {
            // 2. Empty wishlist
            res.json({ recommendations: [], reason: "empty_wishlist" });
            return;
        }
        const wishlistedProductIds = wishlistItems.map(item => new ObjectId(item.productId));
        const productsCollection = getProductsCollection();
        const wishlistedProducts = await productsCollection.find({ _id: { $in: wishlistedProductIds } }).toArray();
        // 3. Fetch candidate products (not in wishlist)
        const candidateProducts = await productsCollection
            .find({ _id: { $nin: wishlistedProductIds } })
            .limit(30)
            .toArray();
        if (candidateProducts.length === 0) {
            res.json({ recommendations: [] });
            return;
        }
        // 4. Build prompt for AI
        const wishlistSummary = wishlistedProducts.map(p => ({
            title: p.title,
            category: p.category,
            price: p.price,
            colors: p.colors,
            sizes: p.sizes,
        }));
        const candidateSummary = candidateProducts.map(p => ({
            id: p._id.toString(),
            title: p.title,
            category: p.category,
            price: p.price,
            colors: p.colors,
        }));
        const systemPrompt = `You are a fashion recommendation expert. Based on the user's wishlist patterns (category preferences, price range, color/style patterns), select the 4 best recommendations from the candidate list. Respond ONLY with valid JSON: { "recommendations": [{ "productId": "...", "reason": "short 1-sentence reason" }] }. Only include productIds from the candidate list. No markdown, no extra text.

User Wishlist Summary:
${JSON.stringify(wishlistSummary)}

Candidate Product List:
${JSON.stringify(candidateSummary)}
`;
        // 5. Call askAI and parse
        let parsed = null;
        try {
            const modelContent = await askAI(systemPrompt, [], false);
            const cleanJson = modelContent.content.replace(/```json/g, "").replace(/```/g, "").trim();
            parsed = JSON.parse(cleanJson);
        }
        catch (e) {
            console.error("AI Recommendation parsing failed, falling back to heuristic:", e);
        }
        let recommendations = [];
        if (parsed && parsed.recommendations && Array.isArray(parsed.recommendations)) {
            // 6. Fetch full products for AI recommendations
            for (const rec of parsed.recommendations.slice(0, 4)) {
                if (!ObjectId.isValid(rec.productId))
                    continue;
                const prod = candidateProducts.find(p => p._id.toString() === rec.productId);
                if (prod) {
                    recommendations.push({ product: prod, reason: rec.reason });
                }
            }
        }
        // 8. Fallback heuristic on AI/parse failure or empty valid results
        if (recommendations.length === 0) {
            const wishlistCategories = [...new Set(wishlistedProducts.map(p => p.category))];
            const heuristicCandidates = candidateProducts
                .filter(p => wishlistCategories.includes(p.category))
                .sort((a, b) => b.rating - a.rating)
                .slice(0, 4);
            // If still empty, just take the top rated candidates
            const finalCandidates = heuristicCandidates.length > 0
                ? heuristicCandidates
                : candidateProducts.sort((a, b) => b.rating - a.rating).slice(0, 4);
            recommendations = finalCandidates.map(p => ({
                product: p,
                reason: "Popular in a category you like"
            }));
        }
        // 7. Return recommendations
        res.json({ recommendations });
    }
    catch (err) {
        console.error(err);
        res.status(500).json({ error: "Internal server error" });
    }
});
// ---- Health ----
app.get("/api/health", (req, res) => {
    res.json({ status: "ok" });
});
const PORT = process.env.PORT || 8000;
if (process.env.VERCEL) {
    connectDB().then(() => ensureIndexes()).catch(console.error);
}
else {
    connectDB().then(async () => {
        await ensureIndexes();
        app.listen(PORT, () => {
            console.log(`Server listening on port ${PORT}`);
        });
    }).catch(console.error);
}
export default app;
//# sourceMappingURL=index.js.map