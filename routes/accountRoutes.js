const express = require('express');
const { getAccount, updateAccount } = require('../controllers/authController');
const { verifyToken } = require('../middlewares/authMiddlewares');

const accountRouter = express.Router();

accountRouter.use(verifyToken); // every account route needs a login

accountRouter.get('/', getAccount);    //Show the logged-in user's details
accountRouter.put('/', updateAccount); // Save changes to the logged-in user's details

module.exports = accountRouter;
