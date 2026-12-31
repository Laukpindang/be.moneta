jest.mock('../generated/prisma/client', () => ({
  PrismaClient: class PrismaClient {},
  Prisma: {
    PrismaClientKnownRequestError: class PrismaClientKnownRequestError extends Error {},
  },
}));

import { Test, TestingModule } from '@nestjs/testing';
import { AllocationsController } from './allocations.controller';
import { AllocationsService } from './allocations.service';

describe('AllocationsController', () => {
  let controller: AllocationsController;
  let service: {
    findAll: jest.Mock;
    findOne: jest.Mock;
    create: jest.Mock;
    replace: jest.Mock;
    update: jest.Mock;
    remove: jest.Mock;
  };

  const req = {
    user: {
      id: '11111111-1111-4111-8111-111111111111',
      username: 'sutarman',
      email: 'sutarman@moneta.id',
    },
  };
  const planId = '22222222-2222-4222-8222-222222222222';

  beforeEach(async () => {
    service = {
      findAll: jest.fn(),
      findOne: jest.fn(),
      create: jest.fn(),
      replace: jest.fn(),
      update: jest.fn(),
      remove: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AllocationsController],
      providers: [{ provide: AllocationsService, useValue: service }],
    }).compile();

    controller = module.get<AllocationsController>(AllocationsController);
  });

  it('delegates CRUD endpoints with authenticated req.user.id', async () => {
    service.findAll.mockResolvedValue([]);
    await controller.findAll(req);
    expect(service.findAll).toHaveBeenCalledWith(req.user.id);

    service.findOne.mockResolvedValue({ id: planId });
    await controller.findOne(req, planId);
    expect(service.findOne).toHaveBeenCalledWith(req.user.id, planId);

    const createDto = { name: 'Bulanan', allocation_items: [] };
    service.create.mockResolvedValue({ id: planId });
    await controller.create(req, createDto);
    expect(service.create).toHaveBeenCalledWith(req.user.id, createDto);

    service.replace.mockResolvedValue({ id: planId });
    await controller.replace(req, planId, createDto);
    expect(service.replace).toHaveBeenCalledWith(req.user.id, planId, createDto);

    const updateDto = { name: 'Diubah' };
    service.update.mockResolvedValue({ id: planId });
    await controller.update(req, planId, updateDto);
    expect(service.update).toHaveBeenCalledWith(req.user.id, planId, updateDto);

    service.remove.mockResolvedValue({ deleted: true, id: planId });
    await controller.remove(req, planId);
    expect(service.remove).toHaveBeenCalledWith(req.user.id, planId);
  });
});
