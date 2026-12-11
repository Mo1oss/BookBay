const express = require('express');
const { getAccount, updateAccount } = require('../controllers/authController');
const { verifyToken } = require('../middlewares/authMiddlewares');

const accountRouter = express.Router();

accountRouter.use(verifyToken); // every account route needs a login

accountRouter.get('/', getAccount);    // My details
accountRouter.put('/', updateAccount); // Update my details

module.exports = accountRouter;
